import { adapter, raise } from '../adapters'
import { around, intBetween, type Rng } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  choice: {
    type: 'AttributeError',
    message: () => "'NoneType' object has no attribute 'is_correct'",
    stack: [
      app('grade_answers', 'quizzes/services/grading.py', 58),
      app('submit_attempt', 'quizzes/services/attempts.py', 34),
      app('submit_quiz', 'quizzes/api.py', 71),
      lib('PathView._sync_view', 'site-packages/ninja/operation.py', 137),
    ],
  },
  font: {
    type: 'OSError',
    message: (r) => `cannot open font resource for template ${intBetween(r, 10, 40)}`,
    stack: [
      lib('truetype', 'site-packages/PIL/ImageFont.py', 879),
      app('render_certificate', 'certificates/render.py', 46),
      app('create_certificate', 'certificates/views.py', 29),
      lib('Flask.dispatch_request', 'site-packages/flask/app.py', 902),
    ],
  },
} satisfies Record<string, ErrorDef>

const live = adapter('live-gateway', 'starlette')
const course = adapter('course-api', 'django-rest')
const quiz = adapter('quiz-api', 'django-ninja')
const recommend = adapter('recommend-api', 'fastapi')
const certificate = adapter('certificate-api', 'flask')

const django = (r: Rng, name: string, handler: Node) =>
  course.request(name, around(r, 2.1), [
    course.middleware('SecurityMiddleware', around(r, 0.2)),
    course.middleware('SessionMiddleware', around(r, 0.4)),
    course.guard('IsAuthenticated', around(r, 0.6), [
      course.sql('SELECT * FROM authtoken_token WHERE key = %s', around(r, 1.8)),
    ]),
    handler,
  ])

const ninja = (r: Rng, name: string, schema: string, handler: Node | null) =>
  quiz.request(name, around(r, 1.6), [
    quiz.middleware('SecurityMiddleware', around(r, 0.2)),
    quiz.guard('JWTAuth', around(r, 0.8)),
    quiz.pipe(schema, around(r, 0.6)),
    ...(handler ? [handler] : []),
  ])

const recommendations = (r: Rng, reloads: boolean) =>
  recommend.request('GET /recommendations', around(r, 0.5), [
    recommend.middleware('CORSMiddleware', around(r, 0.1)),
    recommend.guard('verify_service_token', around(r, 0.4)),
    recommend.pipe('RecommendQuery', around(r, 0.3)),
    // v2.4.0 เอา lru_cache ออก จึงโหลดโมเดลใหม่ทุกคำขอ
    recommend.provider('get_ranking_model', reloads ? around(r, 240, 0.2) : around(r, 0.05)),
    recommend.handler('list_recommendations', around(r, 0.8), [
      recommend.sql(
        'SELECT course_id, embedding FROM course_embeddings ORDER BY embedding <=> $1 LIMIT 40',
        around(r, 11),
      ),
      recommend.provider('rank_courses', around(r, 9, 0.25), [], { native: 'service function' }),
    ]),
  ])

const routes: RouteDef[] = [
  {
    id: 'learning-courses',
    method: 'GET',
    path: '/courses/',
    service: 'course-api',
    via: ['course-api'],
    weight: 22,
    build: ({ r, label }) => ({
      status: 200,
      root: django(
        r,
        label,
        course.handler('CourseViewSet.list', around(r, 1.4), [
          course.sql('SELECT COUNT(*) FROM courses WHERE published', around(r, 3)),
          course.sql('SELECT * FROM courses WHERE published ORDER BY created_at DESC LIMIT 20', around(r, 7)),
          course.pipe('CourseSerializer', around(r, 5)),
        ]),
      ),
    }),
  },
  {
    id: 'learning-course',
    method: 'GET',
    path: '/courses/{id}/',
    service: 'course-api',
    via: ['course-api', 'recommend-api'],
    weight: 18,
    build: ({ r, label, after }) => ({
      status: 200,
      root: django(
        r,
        label,
        course.handler('CourseViewSet.retrieve', around(r, 1.3), [
          course.sql('SELECT * FROM courses WHERE id = %s', around(r, 3)),
          course.sql('SELECT * FROM lessons WHERE course_id = %s ORDER BY position', around(r, 5)),
          course.external('GET recommend-api/recommendations', around(r, 2), [
            recommendations(r, after('recommend-api-2-4-0')),
          ]),
          course.pipe('CourseDetailSerializer', around(r, 4)),
        ]),
      ),
    }),
  },
  {
    id: 'learning-quiz',
    method: 'GET',
    path: '/quizzes/{quiz_id}',
    service: 'quiz-api',
    via: ['quiz-api'],
    weight: 13,
    build: ({ r, label }) => ({
      status: 200,
      root: ninja(
        r,
        label,
        'QuizPath',
        quiz.handler('get_quiz', around(r, 0.8), [
          quiz.sql('SELECT * FROM quizzes WHERE id = %s', around(r, 3)),
          quiz.sql('SELECT * FROM questions WHERE quiz_id = %s ORDER BY position', around(r, 5)),
          quiz.sql('SELECT * FROM choices WHERE question_id IN (%s)', around(r, 6)),
        ]),
      ),
    }),
  },
  {
    id: 'learning-submit',
    method: 'POST',
    path: '/quizzes/{quiz_id}/submit',
    service: 'quiz-api',
    via: ['quiz-api'],
    weight: 14,
    build: ({ r, label, after }) => {
      if (r() < 0.03) return { status: 422, root: ninja(r, label, 'SubmitIn', null) }
      // v3.1.0 ให้ข้ามข้อได้ แต่ตัวตรวจคำตอบยังคิดว่าทุกข้อมีคำตอบ
      const crash = after('quiz-api-3-1-0') && r() < 0.11
      return {
        status: crash ? 500 : 200,
        root: ninja(
          r,
          label,
          'SubmitIn',
          quiz.handler('submit_quiz', around(r, 0.9), [
            quiz.provider('submit_attempt', around(r, 1.6), [
              quiz.sql('SELECT * FROM choices WHERE question_id IN (%s)', around(r, 6)),
              quiz.provider(
                'grade_answers',
                around(r, 3),
                [],
                crash ? { error: raise(ERRORS.choice, r) } : {},
              ),
              ...(crash
                ? []
                : [
                    quiz.sql(
                      'INSERT INTO attempts (quiz_id, user_id, score) VALUES (%s, %s, %s)',
                      around(r, 5),
                    ),
                  ]),
            ]),
          ]),
        ),
      }
    },
  },
  {
    id: 'learning-live',
    method: 'POST',
    path: '/live/{room}/token',
    service: 'live-gateway',
    via: ['live-gateway'],
    weight: 10,
    build: ({ r, label }) => {
      const denied = r() < 0.04
      return {
        status: denied ? 403 : 200,
        root: live.request(label, around(r, 0.3), [
          live.middleware('AuthenticationMiddleware', around(r, 0.5)),
          live.guard("@requires('enrolled')", around(r, 0.2)),
          ...(denied
            ? []
            : [
                live.pipe('request.json()', around(r, 0.1)),
                live.handler('create_room_token', around(r, 0.4), [
                  live.redis('HGET room:state', around(r, 0.9)),
                  live.provider('sign_room_token', around(r, 1.1)),
                ]),
              ]),
        ]),
      }
    },
  },
  {
    id: 'learning-certificate',
    method: 'POST',
    path: '/certificates',
    service: 'certificate-api',
    via: ['certificate-api'],
    weight: 5,
    build: ({ r, label }) => {
      const fail = r() < 0.015
      return {
        status: fail ? 500 : 201,
        root: certificate.request(label, around(r, 0.7), [
          certificate.middleware('load_current_user', around(r, 0.5), [
            certificate.sql('SELECT * FROM users WHERE id = %s', around(r, 2)),
          ]),
          certificate.guard('@login_required', around(r, 0.1)),
          certificate.pipe('CertificateSchema', around(r, 0.5)),
          certificate.handler('create_certificate', around(r, 0.9), [
            certificate.provider(
              'render_certificate',
              around(r, fail ? 4 : 185, 0.25),
              [],
              fail ? { error: raise(ERRORS.font, r) } : {},
            ),
            ...(fail
              ? []
              : [
                  certificate.external('PUT storage.example/certificates', around(r, 62, 0.3)),
                  certificate.interceptor('log_request', around(r, 0.2)),
                ]),
          ]),
        ]),
      }
    },
  },
]

export const rian: ProjectDef = {
  id: 'rian-dee',
  name: 'Rian Dee',
  description: 'เรียนออนไลน์',
  seed: 902_114,
  requests: 9_000,
  services: {
    'course-api': { framework: 'django-rest', version: 'v6.8.0', kind: 'http' },
    'quiz-api': { framework: 'django-ninja', version: 'v3.0.4', kind: 'http' },
    'recommend-api': { framework: 'fastapi', version: 'v2.3.1', kind: 'http' },
    'live-gateway': { framework: 'starlette', version: 'v1.4.0', kind: 'http' },
    'certificate-api': { framework: 'flask', version: 'v2.0.7', kind: 'http' },
  },
  deploys: [
    {
      id: 'recommend-api-2-4-0',
      service: 'recommend-api',
      version: 'v2.4.0',
      previousVersion: 'v2.3.1',
      ts: bangkok('2026-12-24T07:40:00'),
      commit: 'c80e5f2',
      message: 'refactor(model): load ranking model through dependency',
      author: 'nine',
      filesChanged: ['app/dependencies.py', 'app/routers/recommendations.py'],
    },
    {
      id: 'quiz-api-3-1-0',
      service: 'quiz-api',
      version: 'v3.1.0',
      previousVersion: 'v3.0.4',
      ts: bangkok('2026-12-24T08:45:00'),
      commit: '19ad7b6',
      message: 'feat(quiz): allow skipping questions',
      author: 'praew',
      filesChanged: ['quizzes/schemas.py', 'quizzes/services/attempts.py'],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-quiz-submit',
      name: 'ส่งคำตอบไม่สำเร็จ',
      metric: 'errorRate',
      routeId: 'learning-submit',
      threshold: 4,
      windowMinutes: 30,
      channel: 'webhook',
      target: 'https://hooks.example.com/rian-dee',
      enabled: true,
    },
    {
      id: 'rule-course-p95',
      name: 'หน้าคอร์สช้า',
      metric: 'p95',
      routeId: 'learning-course',
      threshold: 200,
      windowMinutes: 30,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
  ],
}
