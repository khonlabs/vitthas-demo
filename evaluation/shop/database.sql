-- A shop that has been open for a while. The data comes from formulas, so it is the same every time.
CREATE TABLE customers (id serial PRIMARY KEY, name text NOT NULL);
CREATE TABLE sessions (token text PRIMARY KEY, customer_id int NOT NULL REFERENCES customers);
CREATE TABLE products (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  price numeric NOT NULL,
  stock int NOT NULL
);
CREATE TABLE price_changes (
  id serial PRIMARY KEY,
  product_id int NOT NULL REFERENCES products,
  price numeric NOT NULL,
  valid_from timestamptz NOT NULL
);
CREATE TABLE coupons (code text PRIMARY KEY, discount numeric NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE orders (
  id serial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers,
  total numeric NOT NULL,
  status text NOT NULL,
  charge_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
  id serial PRIMARY KEY,
  order_id int NOT NULL REFERENCES orders,
  product_id int NOT NULL REFERENCES products,
  quantity int NOT NULL
);

INSERT INTO customers (name) SELECT 'Customer ' || n FROM generate_series(1, 500) n;
INSERT INTO sessions SELECT 'session-' || n, n FROM generate_series(1, 500) n;
INSERT INTO products (name, description, category, price, stock)
  SELECT
    (ARRAY['Shirt', 'Shoes', 'Bag', 'Lamp', 'Desk', 'Phone', 'Watch', 'Chair'])[n % 8 + 1] || ' ' || n,
    repeat('Made in small batches by local workshops. ', 8) || md5(n::text),
    (ARRAY['fashion', 'home', 'gadget'])[n % 3 + 1],
    n % 900 + 10,
    n % 50
  FROM generate_series(1, 40000) n;
INSERT INTO price_changes (product_id, price, valid_from)
  SELECT n % 40000 + 1, n % 900 + 10, now() - n * interval '1 minute' FROM generate_series(1, 300000) n;
INSERT INTO coupons VALUES
  ('WELCOME', 0.1, now() + interval '1 year'),
  ('PAYDAY', 0.05, now() + interval '1 year'),
  ('NEWYEAR', 0.2, now() - interval '30 days');
-- Regulars order far more often than other customers.
INSERT INTO orders (customer_id, total, status, created_at)
  SELECT (power(n * 7919 % 10007 / 10007.0, 2) * 499)::int + 1, n % 900 + 10, 'paid', now() - n * interval '10 minutes'
  FROM generate_series(1, 20000) n;
INSERT INTO order_items (order_id, product_id, quantity)
  SELECT n % 20000 + 1, n * 7919 % 40000 + 1, n % 3 + 1 FROM generate_series(1, 60000) n;

CREATE INDEX ON products (lower(name) text_pattern_ops);
CREATE INDEX ON orders (customer_id);
CREATE INDEX ON order_items (order_id);
VACUUM ANALYZE;
