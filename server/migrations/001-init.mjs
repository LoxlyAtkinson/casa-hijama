export const version = '001-init';

export const statements = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(80) PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(180) NOT NULL,
    category VARCHAR(40) NOT NULL,
    description TEXT NOT NULL,
    price_cents INT NULL,
    price_label VARCHAR(80) NOT NULL,
    image VARCHAR(255) NOT NULL,
    stock_status VARCHAR(24) NOT NULL DEFAULT 'available',
    stock_quantity INT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    featured TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_products_active_category (active, category)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS orders (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    request_id CHAR(36) NULL UNIQUE,
    reference VARCHAR(32) NULL UNIQUE,
    status VARCHAR(32) NOT NULL DEFAULT 'REQUESTED',
    customer_name VARCHAR(160) NOT NULL,
    customer_phone VARCHAR(40) NOT NULL,
    customer_email VARCHAR(180) NULL,
    fulfillment_method VARCHAR(20) NOT NULL,
    delivery_address VARCHAR(500) NULL,
    notes VARCHAR(500) NULL,
    known_subtotal_cents INT NOT NULL DEFAULT 0,
    has_unknown_prices TINYINT(1) NOT NULL DEFAULT 0,
    payment_link VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_orders_status_created (status, created_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    product_id INT NOT NULL,
    product_name VARCHAR(180) NOT NULL,
    quantity INT NOT NULL,
    unit_price_cents INT NULL,
    price_label VARCHAR(80) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    INDEX idx_order_items_order (order_id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS services (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(140) NOT NULL,
    duration_minutes INT NOT NULL,
    buffer_minutes INT NOT NULL DEFAULT 60,
    active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS therapists (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(140) NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS bookings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    request_id CHAR(36) NULL UNIQUE,
    reference VARCHAR(32) NULL UNIQUE,
    status VARCHAR(32) NOT NULL DEFAULT 'REQUESTED',
    customer_name VARCHAR(160) NOT NULL,
    customer_phone VARCHAR(40) NOT NULL,
    customer_email VARCHAR(180) NULL,
    service_id INT NOT NULL,
    service_name VARCHAR(140) NOT NULL,
    therapist_id INT NOT NULL,
    therapist_name VARCHAR(140) NOT NULL,
    booking_date DATE NOT NULL,
    start_minute SMALLINT NOT NULL,
    end_minute SMALLINT NOT NULL,
    people INT NOT NULL DEFAULT 1,
    notes VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (service_id) REFERENCES services(id),
    FOREIGN KEY (therapist_id) REFERENCES therapists(id),
    INDEX idx_bookings_date_status (booking_date, status)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS booking_slots (
    therapist_id INT NOT NULL,
    booking_date DATE NOT NULL,
    slot_index SMALLINT NOT NULL,
    booking_id BIGINT NOT NULL,
    PRIMARY KEY (therapist_id, booking_date, slot_index),
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    INDEX idx_booking_slots_booking (booking_id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS enquiries (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    request_id CHAR(36) NULL UNIQUE,
    reference VARCHAR(32) NULL UNIQUE,
    status ENUM('NEW','CONTACTED','RESOLVED') NOT NULL DEFAULT 'NEW',
    customer_name VARCHAR(160) NOT NULL,
    customer_email VARCHAR(180) NOT NULL,
    customer_phone VARCHAR(40) NULL,
    category ENUM('consultation','availability','products','bookings','other') NOT NULL,
    message VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_enquiries_status_created (status, created_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS site_settings (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS admin_users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(180) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(140) NOT NULL,
    role ENUM('STAFF','SUPER_ADMIN') NOT NULL DEFAULT 'STAFF',
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash CHAR(64) PRIMARY KEY,
    admin_id INT NOT NULL,
    csrf_token CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE,
    INDEX idx_admin_sessions_expires (expires_at)
  ) ENGINE=InnoDB`,
];
