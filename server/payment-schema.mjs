export async function ensurePaymentSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS payment_attempts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL UNIQUE,
    request_key CHAR(36) NOT NULL UNIQUE,
    provider VARCHAR(24) NOT NULL DEFAULT 'YOCO',
    provider_mode VARCHAR(12) NOT NULL DEFAULT 'test',
    provider_merchant_id VARCHAR(100) NOT NULL,
    checkout_id VARCHAR(120) NULL UNIQUE,
    amount_cents INT NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'ZAR',
    snapshot_json TEXT NOT NULL,
    snapshot_sha256 CHAR(64) NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'CREATING',
    redirect_url VARCHAR(1000) NULL,
    expires_at DATETIME NOT NULL,
    expired_notified_at DATETIME NULL,
    last_error_code VARCHAR(80) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    INDEX idx_payment_attempts_state_expiry (state, expires_at)
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS payment_events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_id VARCHAR(120) NOT NULL UNIQUE,
    webhook_id VARCHAR(120) NOT NULL UNIQUE,
    event_type VARCHAR(60) NOT NULL,
    checkout_id VARCHAR(120) NULL,
    attempt_id BIGINT NULL,
    payload_sha256 CHAR(64) NOT NULL,
    result VARCHAR(80) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (attempt_id) REFERENCES payment_attempts(id) ON DELETE SET NULL,
    INDEX idx_payment_events_attempt (attempt_id, id)
  ) ENGINE=InnoDB`);
}
