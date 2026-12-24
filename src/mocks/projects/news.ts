import { adapter, raise } from '../adapters'
import { around, intBetween, type Rng } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  image: {
    type: 'UnidentifiedImageError',
    message: (r) => `cannot identify image file uploaded as asset ${intBetween(r, 10_000, 99_000)}`,
    stack: [
      lib('open', 'site-packages/PIL/Image.py', 3580),
      app('ImageService.resize', 'app/services/images.py', 63),
      app('upload_image', 'app/controllers/media.py', 38),
      lib('Application.handle', 'site-packages/blacksheep/server/application.py', 741),
    ],
  },
  slug: {
    type: 'errors.E_ROW_NOT_FOUND',
    message: () => 'Row not found',
    stack: [
      lib(
        'ModelQueryBuilder.firstOrFail',
        'node_modules/@adonisjs/lucid/build/src/orm/query_builder/index.js',
        402,
      ),
      app('ArticleService.publish', 'app/services/article_service.ts', 51),
      app('ArticlesController.publish', 'app/controllers/articles_controller.ts', 44),
    ],
  },
} satisfies Record<string, ErrorDef>

const web = adapter('web-edge', 'h3')
const cms = adapter('cms-api', 'adonisjs')
const feed = adapter('feed-api', 'litestar')
const media = adapter('media-api', 'blacksheep')

const h3 = (r: Rng, name: string, handler: Node) =>
  web.request(name, around(r, 0.2), [
    web.middleware('handleCors', around(r, 0.1)),
    web.middleware('useSession', around(r, 0.3)),
    handler,
    web.interceptor('onResponse: cacheHeaders', around(r, 0.1)),
  ])

const adonis = (r: Rng, name: string, handler: Node, validator?: string) =>
  cms.request(name, around(r, 0.8), [
    cms.middleware('container_bindings_middleware', around(r, 0.1)),
    cms.middleware('bodyparser_middleware', around(r, 0.3)),
    cms.guard('auth_middleware', around(r, 0.9)),
    ...(validator ? [cms.pipe(validator, around(r, 0.7))] : []),
    handler,
  ])

const article = (r: Rng) =>
  adonis(
    r,
    'GET /articles/:slug',
    cms.handler('ArticlesController.show', around(r, 0.8), [
      cms.provider('ArticleService.findBySlug', around(r, 2.2), [
        cms.sql('SELECT * FROM articles WHERE slug = $1 LIMIT 1', around(r, 6)),
        cms.sql('SELECT * FROM authors WHERE id = $1', around(r, 3)),
        cms.sql(
          'SELECT * FROM articles WHERE tag_ids && $1 ORDER BY published_at DESC LIMIT 6',
          around(r, 72, 0.35),
        ),
      ]),
    ]),
  )

const routes: RouteDef[] = [
  {
    id: 'news-article',
    method: 'GET',
    path: '/news/:slug',
    service: 'web-edge',
    via: ['web-edge', 'cms-api'],
    weight: 34,
    build: ({ r, label, after }) => {
      // v5.0.0 ใส่ session ลงใน cache key คำขอเกือบทั้งหมดจึงไม่เจอ cache จนแก้ใน v5.0.1
      const broken = after('web-edge-5-0-0') && !after('web-edge-5-0-1')
      const hit = r() < (broken ? 0.04 : 0.96)
      return {
        status: 200,
        root: h3(
          r,
          label,
          web.handler('articlePage', around(r, 1.4), [
            web.redis('GET cache:article', around(r, 0.9)),
            ...(hit
              ? []
              : [
                  web.external('GET cms-api/articles/:slug', around(r, 1.6), [article(r)]),
                  web.redis('SETEX cache:article', around(r, 1)),
                ]),
          ]),
        ),
      }
    },
  },
  {
    id: 'news-feed',
    method: 'GET',
    path: '/feed',
    service: 'feed-api',
    via: ['feed-api'],
    weight: 24,
    build: ({ r, label }) => ({
      status: 200,
      root: feed.request(label, around(r, 0.3), [
        feed.middleware('CompressionMiddleware', around(r, 0.8)),
        feed.guard('reader_guard', around(r, 0.3)),
        feed.provider('provide_feed_service', around(r, 0.2)),
        feed.handler('FeedController.list_items', around(r, 0.6), [
          feed.provider(
            'FeedService.for_reader',
            around(r, 1.9),
            [
              feed.redis('ZREVRANGE feed:reader', around(r, 1)),
              feed.sql('SELECT * FROM articles WHERE id = ANY($1)', around(r, 6)),
            ],
            { native: 'service method' },
          ),
        ]),
        feed.pipe('FeedItemDTO', around(r, 0.9)),
      ]),
    }),
  },
  {
    id: 'news-publish',
    method: 'POST',
    path: '/articles/:id/publish',
    service: 'cms-api',
    via: ['cms-api'],
    weight: 7,
    build: ({ r, label }) => {
      const missing = r() < 0.01
      return {
        status: missing ? 500 : 200,
        root: adonis(
          r,
          label,
          cms.handler('ArticlesController.publish', around(r, 0.7), [
            cms.provider(
              'ArticleService.publish',
              around(r, 2),
              [
                cms.sql('SELECT * FROM articles WHERE id = $1 LIMIT 1', around(r, 4)),
                ...(missing
                  ? []
                  : [
                      cms.sql('UPDATE articles SET published_at = now() WHERE id = $1', around(r, 6)),
                      cms.redis('PUBLISH article:published', around(r, 0.8)),
                    ]),
              ],
              missing ? { error: raise(ERRORS.slug, r) } : {},
            ),
          ]),
          'publishArticleValidator',
        ),
      }
    },
  },
  {
    id: 'news-upload',
    method: 'POST',
    path: '/media/images',
    service: 'media-api',
    via: ['media-api'],
    weight: 9,
    build: ({ r, label }) => {
      const broken = r() < 0.018
      return {
        status: broken ? 500 : 201,
        root: media.request(label, around(r, 0.3), [
          media.middleware('tracing_middleware', around(r, 0.1)),
          media.guard("@auth('editor')", around(r, 0.5)),
          media.pipe('FromFiles', around(r, 6)),
          media.handler('upload_image', around(r, 0.7), [
            media.provider(
              'ImageService.resize',
              around(r, broken ? 2 : 115, 0.3),
              [],
              broken ? { error: raise(ERRORS.image, r) } : {},
            ),
            ...(broken
              ? []
              : [
                  media.external('PUT storage.example/images', around(r, 58, 0.3)),
                  media.sql('INSERT INTO assets (path, width, height) VALUES ($1, $2, $3)', around(r, 4)),
                ]),
          ]),
        ]),
      }
    },
  },
]

export const khao: ProjectDef = {
  id: 'khao-den',
  name: 'Khao Den',
  description: 'เว็บข่าว',
  seed: 318_447,
  requests: 7_000,
  services: {
    'web-edge': { framework: 'h3', version: 'v4.9.1', kind: 'http' },
    'cms-api': { framework: 'adonisjs', version: 'v3.3.0', kind: 'http' },
    'feed-api': { framework: 'litestar', version: 'v1.8.2', kind: 'http' },
    'media-api': { framework: 'blacksheep', version: 'v1.2.5', kind: 'http' },
  },
  deploys: [
    {
      id: 'web-edge-5-0-0',
      service: 'web-edge',
      version: 'v5.0.0',
      previousVersion: 'v4.9.1',
      ts: bangkok('2026-12-24T07:30:00'),
      commit: 'b3f8810',
      message: 'feat(session): personalize article page',
      author: 'ploy',
      filesChanged: ['server/routes/news/[slug].ts', 'server/utils/cache-key.ts'],
    },
    {
      id: 'web-edge-5-0-1',
      service: 'web-edge',
      version: 'v5.0.1',
      previousVersion: 'v5.0.0',
      ts: bangkok('2026-12-24T09:10:00'),
      commit: '0c94e7d',
      message: 'fix(cache): drop session from article cache key',
      author: 'ploy',
      filesChanged: ['server/utils/cache-key.ts'],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-article-p95',
      name: 'หน้าข่าวช้า',
      metric: 'p95',
      routeId: 'news-article',
      threshold: 60,
      windowMinutes: 15,
      channel: 'webhook',
      target: 'https://hooks.example.com/khao-den',
      enabled: true,
    },
    {
      id: 'rule-upload-errors',
      name: 'อัปโหลดรูปล้มเหลว',
      metric: 'errorRate',
      routeId: 'news-upload',
      threshold: 8,
      windowMinutes: 60,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
  ],
}
