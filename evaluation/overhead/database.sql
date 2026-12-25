-- About the size of a real small shop. The values come from formulas, so the data is the same every time.
CREATE TABLE customers (id serial PRIMARY KEY, name text NOT NULL);
CREATE TABLE products (id serial PRIMARY KEY, name text NOT NULL, price numeric NOT NULL, stock int NOT NULL);
CREATE TABLE orders (
  id serial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers,
  total numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
  id serial PRIMARY KEY,
  order_id int NOT NULL REFERENCES orders,
  product_id int NOT NULL REFERENCES products,
  quantity int NOT NULL
);
CREATE INDEX ON order_items (order_id);

INSERT INTO customers (name) SELECT 'Customer ' || n FROM generate_series(1, 5000) n;
INSERT INTO products (name, price, stock) SELECT 'Product ' || n, n % 900 + 10, n % 50 FROM generate_series(1, 10000) n;
INSERT INTO orders (customer_id, total) SELECT n % 5000 + 1, n % 900 + 10 FROM generate_series(1, 20000) n;
INSERT INTO order_items (order_id, product_id, quantity)
  SELECT n % 20000 + 1, n * 7919 % 10000 + 1, n % 3 + 1 FROM generate_series(1, 60000) n;
VACUUM ANALYZE;
