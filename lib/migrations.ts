import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

type Step = (db: PoolConnection) => Promise<void>;
type Migration = { id: string; up: Step; down?: Step };

async function hasColumn(db: PoolConnection, tableName: string, column: string) {
  const [rows] = await db.query<RowDataPacket[]>(`SHOW COLUMNS FROM ${tableName} LIKE '${column}'`);
  return rows.length > 0;
}

async function hasIndex(db: PoolConnection, tableName: string, index: string) {
  const [rows] = await db.query<RowDataPacket[]>("SHOW INDEX FROM ?? WHERE Key_name = ?", [tableName, index]);
  return rows.length > 0;
}

function sqlFile(name: string): Step {
  return async (db) => {
    const text = await readFile(join(process.cwd(), "migrations", `${name}.sql`), "utf8");
    for (const statement of text.replace(/^\s*--.*$/gm, "").split(/;\s*$/m)) {
      if (statement.trim()) await db.query(statement);
    }
  };
}

// English, Swahili, Chinese.
const categories = [
  ["Gemstones", "Vito", "宝石"],
  ["Jewellery", "Vito vya mapambo", "珠宝首饰"],
  ["Electronics", "Vifaa vya kielektroniki", "电子产品"],
  ["Computers & Laptops", "Kompyuta na laptop", "电脑与笔记本"],
  ["Computer Accessories", "Vifaa vya kompyuta", "电脑配件"],
  ["Mobile Phones & Accessories", "Simu na vifaa vyake", "手机及配件"],
  ["Vehicles", "Magari", "汽车"],
  ["Motorcycles", "Pikipiki", "摩托车"],
  ["Machinery & Equipment", "Mitambo na vifaa", "机械设备"],
  ["Furniture & Household Items", "Samani na vifaa vya nyumbani", "家具与家居用品"],
  ["Collectibles & Antiques", "Vitu vya kumbukumbu na vya kale", "收藏品与古董"],
  ["Other", "Nyingine", "其他"],
];

const audit = `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL, deleted_by BIGINT UNSIGNED NULL`;

const table = (name: string, columns: string): Migration["up"] => async (db) => {
  await db.query(`CREATE TABLE IF NOT EXISTS ${name} (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, ${columns}, ${audit}
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
};

// Tables for the live auction room. A generated column is NULL once a row no longer counts,
// so its UNIQUE key allows only one active session per auction and one open lot per session.
const liveTables: [string, string, string][] = [
  ["0018", "live_sessions", `auction_id BIGINT UNSIGNED NOT NULL, room_name VARCHAR(80) NOT NULL UNIQUE, room_sid VARCHAR(64) NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'draft', started_by BIGINT UNSIGNED NULL, started_at DATETIME NULL, ended_at DATETIME NULL,
    active_auction_id BIGINT UNSIGNED AS (IF(status IN ('completed','cancelled') OR deleted_at IS NOT NULL, NULL, auction_id)) VIRTUAL,
    UNIQUE (active_auction_id), INDEX (auction_id)`],
  ["0019", "live_participants", `session_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NULL, identity VARCHAR(80) NOT NULL,
    name VARCHAR(120) NOT NULL, role VARCHAR(12) NOT NULL, joined_at DATETIME NULL, left_at DATETIME NULL,
    chat_blocked_at DATETIME NULL, blocked_at DATETIME NULL, UNIQUE (session_id, identity)`],
  ["0020", "live_events", `session_id BIGINT UNSIGNED NOT NULL, lot_id BIGINT UNSIGNED NULL, user_id BIGINT UNSIGNED NULL,
    action VARCHAR(30) NOT NULL, details TEXT NULL, INDEX (session_id, id)`],
  ["0021", "live_lot_rounds", `session_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL, lot_id BIGINT UNSIGNED NOT NULL,
    status VARCHAR(8) NOT NULL DEFAULT 'open', opened_at DATETIME NOT NULL, closed_at DATETIME NULL,
    open_session_id BIGINT UNSIGNED AS (IF(status = 'open' AND deleted_at IS NULL, session_id, NULL)) VIRTUAL,
    UNIQUE (open_session_id), INDEX (lot_id)`],
  ["0022", "live_bids", `round_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL, lot_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL, amount DECIMAL(15,2) NOT NULL, UNIQUE (round_id, amount), INDEX (lot_id)`],
  ["0023", "live_lot_results", `round_id BIGINT UNSIGNED NOT NULL UNIQUE, auction_id BIGINT UNSIGNED NOT NULL,
    lot_id BIGINT UNSIGNED NOT NULL UNIQUE, bid_id BIGINT UNSIGNED NOT NULL UNIQUE, winner_user_id BIGINT UNSIGNED NOT NULL,
    amount DECIMAL(15,2) NOT NULL, confirmed_at DATETIME NOT NULL`],
  ["0024", "live_chat", `session_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL, message VARCHAR(500) NOT NULL,
    INDEX (session_id, id)`],
  ["0025", "live_moderators", `auction_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL, UNIQUE (auction_id, user_id)`],
  ["0026", "live_webhooks", `event_id VARCHAR(80) NOT NULL UNIQUE, event VARCHAR(40) NOT NULL`],
];

const liveIndexes = [
  ["live_lot_rounds", "live_rounds_auction", "auction_id"],
  ["live_events", "live_events_action", "session_id, action, created_at"],
  ["live_events", "live_events_user", "user_id, created_at"],
  ["live_participants", "live_participants_user", "session_id, user_id"],
];

// Composite indexes added in 0037 for auction/session/lot/round/bidder/time/amount access paths.
const performanceIndexes: [string, string, string][] = [
  ["live_bids", "live_bids_round_time", "round_id, created_at, id"],
  ["live_bids", "live_bids_round_user", "round_id, user_id"],
  ["live_bids", "live_bids_round_amount_time", "round_id, amount, created_at"],
  ["live_bids", "live_bids_user_time", "user_id, created_at"],
  ["live_bids", "live_bids_auction_time", "auction_id, created_at"],
  ["live_bids", "live_bids_lot_time", "lot_id, created_at"],
  ["live_bids", "live_bids_manual_time", "manual_lot_id, created_at"],
  ["live_lot_rounds", "live_rounds_session_lot", "session_id, lot_id, id"],
  ["live_lot_rounds", "live_rounds_session_status", "session_id, status, id"],
  ["live_lot_rounds", "live_rounds_auction_opened", "auction_id, opened_at"],
  ["live_lot_rounds", "live_rounds_manual", "manual_lot_id, id"],
  ["live_events", "live_events_session_time", "session_id, created_at, id"],
  ["live_events", "live_events_user_action_time", "user_id, action, created_at"],
  ["live_events", "live_events_action_time", "action, created_at"],
  ["live_participants", "live_participants_present", "session_id, left_at, blocked_at"],
  ["live_participants", "live_participants_user_session", "user_id, session_id"],
  ["live_sessions", "live_sessions_auction_status", "auction_id, status, id"],
  ["live_manual_lots", "live_manual_lots_session_lot", "session_id, id"],
  ["live_lot_results", "live_lot_results_auction_time", "auction_id, confirmed_at"],
  ["live_lot_results", "live_lot_results_winner", "winner_user_id, confirmed_at"],
  ["live_visits", "live_visits_session_left", "session_id, left_at"],
  ["live_visits", "live_visits_session_user", "session_id, user_id"],
];

// Added in 0045 for the admin bid ledger, which sorts and filters by time across all auctions.
const adminBidIndexes: [string, string, string][] = [
  ["live_bids", "live_bids_created", "created_at, id"],
  ["live_bid_requests", "live_bid_requests_outcome_time", "outcome, created_at, id"],
];

// Add new migrations at the end. Never edit one that has already run.
const migrations: Migration[] = [
  {
    id: "0001_create_schema_migrations",
    up: async (db) => {
      await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(190) NOT NULL PRIMARY KEY,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        created_by BIGINT UNSIGNED NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        updated_by BIGINT UNSIGNED NULL,
        deleted_at DATETIME NULL,
        deleted_by BIGINT UNSIGNED NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    },
  },
  {
    id: "0002_create_users",
    up: table("users", `full_name VARCHAR(120) NOT NULL, phone VARCHAR(20) NOT NULL UNIQUE,
      email VARCHAR(190) NOT NULL UNIQUE, nida_encrypted VARCHAR(255) NOT NULL, nida_hash CHAR(64) NOT NULL UNIQUE,
      nida_verified_at DATETIME NULL, password_hash VARCHAR(255) NOT NULL, email_verified_at DATETIME NULL`),
  },
  {
    id: "0003_create_email_otps",
    up: table("email_otps", `user_id BIGINT UNSIGNED NOT NULL, code_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL, attempts TINYINT UNSIGNED NOT NULL DEFAULT 0, INDEX (user_id)`),
  },
  {
    id: "0004_create_terms_acceptances",
    up: table("terms_acceptances", `user_id BIGINT UNSIGNED NOT NULL, terms_version VARCHAR(30) NOT NULL,
      accepted_at DATETIME NOT NULL, ip_address VARCHAR(45) NOT NULL, INDEX (user_id)`),
  },
  {
    id: "0005_create_sessions",
    up: table("sessions", `user_id BIGINT UNSIGNED NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL, INDEX (user_id)`),
  },
  {
    id: "0006_create_login_logs",
    up: table("login_logs", `user_id BIGINT UNSIGNED NULL, email VARCHAR(190) NOT NULL, success TINYINT(1) NOT NULL DEFAULT 0,
      reason VARCHAR(20) NOT NULL, ip_address VARCHAR(45) NOT NULL, browser VARCHAR(40) NOT NULL, device VARCHAR(40) NOT NULL,
      user_agent VARCHAR(500) NOT NULL, location_status VARCHAR(20) NOT NULL, latitude DECIMAL(9,6) NULL, longitude DECIMAL(9,6) NULL,
      INDEX (email, created_at), INDEX (ip_address, created_at), INDEX (user_id)`),
  },
  {
    id: "0007_add_user_role",
    up: async (db) => {
      const [columns] = await db.query<RowDataPacket[]>("SHOW COLUMNS FROM users LIKE 'role'");
      if (columns.length) return;
      await db.query(`ALTER TABLE users ADD role VARCHAR(20) NOT NULL DEFAULT 'user', MODIFY phone VARCHAR(20) NULL,
        MODIFY nida_encrypted VARCHAR(255) NULL, MODIFY nida_hash CHAR(64) NULL`);
    },
  },
  {
    id: "0008_create_auctions",
    up: table("auctions", `title VARCHAR(150) NOT NULL, description TEXT NOT NULL, location VARCHAR(150) NOT NULL,
      starts_at DATETIME NOT NULL, published_at DATETIME NULL, INDEX (starts_at)`),
  },
  {
    // Kept so the numbering stays the same. Accounts live only in the database: auctioneers are added from the admin dashboard.
    id: "0009_seed_auctioneer",
    up: async () => {},
  },
  {
    id: "0010_create_products",
    up: table("products", `auction_id BIGINT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL, description TEXT NOT NULL,
      specifications TEXT NOT NULL, starting_price BIGINT UNSIGNED NOT NULL, bid_increment BIGINT UNSIGNED NOT NULL, INDEX (auction_id)`),
  },
  {
    id: "0011_create_media",
    up: table("media", `auction_id BIGINT UNSIGNED NOT NULL, product_id BIGINT UNSIGNED NULL, file_name VARCHAR(60) NOT NULL UNIQUE,
      mime VARCHAR(30) NOT NULL, size BIGINT UNSIGNED NOT NULL, INDEX (auction_id, product_id)`),
  },
  {
    id: "0012_create_notifications",
    up: table("notifications", `user_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL, lang CHAR(2) NOT NULL,
      remind_24_sent_at DATETIME NULL, remind_1_sent_at DATETIME NULL, UNIQUE (user_id, auction_id)`),
  },
  {
    id: "0013_create_auction_categories",
    up: async (db) => {
      await table("auction_categories", `name_en VARCHAR(80) NOT NULL UNIQUE, name_sw VARCHAR(80) NOT NULL,
        name_zh VARCHAR(80) NOT NULL`)(db);
      await db.query("INSERT IGNORE INTO auction_categories (name_en, name_sw, name_zh) VALUES ?", [categories]);
    },
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS auction_categories");
    },
  },
  {
    id: "0014_create_auction_lots",
    up: table("auction_lots", `auction_id BIGINT UNSIGNED NOT NULL, category_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(150) NOT NULL, description TEXT NOT NULL, specifications TEXT NOT NULL,
      starting_price DECIMAL(15,2) NOT NULL, bid_increment DECIMAL(15,2) NOT NULL,
      legacy_product_id BIGINT UNSIGNED NULL UNIQUE, INDEX (auction_id), INDEX (category_id),
      FOREIGN KEY (auction_id) REFERENCES auctions (id), FOREIGN KEY (category_id) REFERENCES auction_categories (id)`),
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS auction_lots");
    },
  },
  {
    id: "0015_add_lot_media_columns",
    up: async (db) => {
      if (!(await hasColumn(db, "media", "lot_id"))) {
        await db.query(`ALTER TABLE media ADD lot_id BIGINT UNSIGNED NULL, ADD kind VARCHAR(10) NOT NULL DEFAULT 'lot',
          ADD position INT UNSIGNED NOT NULL DEFAULT 0, ADD is_primary TINYINT(1) NOT NULL DEFAULT 0, ADD INDEX (lot_id)`);
      }
      // Old auction files: the first photo becomes the banner, the rest stay as other auction media.
      await db.query("UPDATE media SET kind = 'gallery' WHERE product_id IS NULL AND lot_id IS NULL AND kind = 'lot'");
      await db.query(`UPDATE media m JOIN (SELECT MIN(id) AS id FROM media
        WHERE kind = 'gallery' AND deleted_at IS NULL AND mime LIKE 'image/%' GROUP BY auction_id) f ON f.id = m.id
        SET m.kind = 'banner'`);
    },
    down: async (db) => {
      if (!(await hasColumn(db, "media", "lot_id"))) return;
      // Without lot_id, files added to new lots would look like auction files, so hide them. Nothing is erased.
      await db.query("UPDATE media SET deleted_at = UTC_TIMESTAMP() WHERE lot_id IS NOT NULL AND product_id IS NULL AND deleted_at IS NULL");
      await db.query("ALTER TABLE media DROP COLUMN lot_id, DROP COLUMN kind, DROP COLUMN position, DROP COLUMN is_primary");
    },
  },
  {
    // Copies the old gemstones into auction lots. The products table is kept as a backup.
    id: "0016_copy_products_to_lots",
    up: async (db) => {
      await db.query(`INSERT INTO auction_lots (auction_id, category_id, name, description, specifications, starting_price,
          bid_increment, legacy_product_id, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
        SELECT p.auction_id, c.id, p.name, p.description, p.specifications, p.starting_price, p.bid_increment, p.id,
          p.created_at, p.created_by, p.updated_at, p.updated_by, p.deleted_at, p.deleted_by
        FROM products p JOIN auctions a ON a.id = p.auction_id JOIN auction_categories c ON c.name_en = 'Gemstones'
        WHERE NOT EXISTS (SELECT 1 FROM auction_lots l WHERE l.legacy_product_id = p.id)`);
      await db.query("UPDATE media m JOIN auction_lots l ON l.legacy_product_id = m.product_id SET m.lot_id = l.id WHERE m.lot_id IS NULL");
    },
    down: async (db) => {
      await db.query("UPDATE media SET lot_id = NULL WHERE product_id IS NOT NULL");
    },
  },
  {
    id: "0017_add_auction_slug_category",
    up: async (db) => {
      if (await hasColumn(db, "auctions", "slug")) return;
      await db.query(`ALTER TABLE auctions ADD slug VARCHAR(190) NULL, ADD category_id BIGINT UNSIGNED NULL,
        ADD UNIQUE KEY auctions_slug_unique (slug),
        ADD CONSTRAINT auctions_category_fk FOREIGN KEY (category_id) REFERENCES auction_categories (id)`);
    },
    down: async (db) => {
      if (!(await hasColumn(db, "auctions", "slug"))) return;
      await db.query("ALTER TABLE auctions DROP FOREIGN KEY auctions_category_fk");
      await db.query("ALTER TABLE auctions DROP COLUMN slug, DROP COLUMN category_id");
    },
  },
  ...liveTables.map(([number, name, columns]): Migration => ({
    id: `${number}_create_${name}`,
    up: table(name, columns),
    down: async (db) => {
      await db.query(`DROP TABLE IF EXISTS ${name}`);
    },
  })),
  {
    id: "0027_add_live_stage_columns",
    up: async (db) => {
      if (await hasColumn(db, "live_sessions", "presented_lot_id")) return;
      await db.query(`ALTER TABLE live_sessions ADD presented_lot_id BIGINT UNSIGNED NULL,
        ADD comments_enabled TINYINT(1) NOT NULL DEFAULT 1, ADD pinned_message VARCHAR(500) NULL, ADD pinned_at DATETIME NULL`);
    },
    down: async (db) => {
      if (!(await hasColumn(db, "live_sessions", "presented_lot_id"))) return;
      await db.query("ALTER TABLE live_sessions DROP COLUMN presented_lot_id, DROP COLUMN comments_enabled, DROP COLUMN pinned_message, DROP COLUMN pinned_at");
    },
  },
  {
    id: "0028_add_round_outcome",
    up: async (db) => {
      if (!(await hasColumn(db, "live_lot_rounds", "outcome"))) await db.query("ALTER TABLE live_lot_rounds ADD outcome VARCHAR(8) NULL");
    },
    down: async (db) => {
      if (await hasColumn(db, "live_lot_rounds", "outcome")) await db.query("ALTER TABLE live_lot_rounds DROP COLUMN outcome");
    },
  },
  {
    id: "0029_create_live_chat_likes",
    up: table("live_chat_likes", "chat_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL, organization_id BIGINT UNSIGNED NULL, UNIQUE (chat_id, user_id)"),
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_chat_likes");
    },
  },
  {
    // Items typed in during a live session. They are not part of the auction catalogue.
    id: "0030_create_live_manual_lots",
    up: table("live_manual_lots", `session_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL,
      lot_number VARCHAR(20) NOT NULL, starting_price DECIMAL(15,2) NOT NULL, bid_increment DECIMAL(15,2) NOT NULL,
      UNIQUE (session_id, lot_number)`),
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_manual_lots");
    },
  },
  {
    // A round, bid or result belongs to either a saved lot (lot_id) or a manual one (manual_lot_id).
    id: "0031_link_manual_lots",
    up: async (db) => {
      if (!(await hasColumn(db, "live_sessions", "presented_manual_id"))) {
        await db.query("ALTER TABLE live_sessions ADD presented_manual_id BIGINT UNSIGNED NULL");
      }
      for (const [name, index] of [["live_lot_rounds", "INDEX"], ["live_bids", "INDEX"], ["live_lot_results", "UNIQUE"]]) {
        if (await hasColumn(db, name, "manual_lot_id")) continue;
        await db.query(`ALTER TABLE ${name} MODIFY lot_id BIGINT UNSIGNED NULL,
          ADD manual_lot_id BIGINT UNSIGNED NULL, ADD ${index} (manual_lot_id)`);
      }
    },
  },
  {
    // One row per LiveKit connection, so every visit keeps its own join and leave time.
    id: "0032_create_live_visits",
    up: table("live_visits", `organization_id BIGINT UNSIGNED NULL, session_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
      participant_sid VARCHAR(64) NOT NULL UNIQUE, role VARCHAR(12) NOT NULL, joined_at DATETIME NOT NULL, left_at DATETIME NULL,
      INDEX (session_id, user_id)`),
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_visits");
    },
  },
  {
    // The first live tables were created without organization_id.
    id: "0033_add_live_organization_id",
    up: async (db) => {
      for (const [, name] of liveTables) {
        if (!(await hasColumn(db, name, "organization_id"))) await db.query(`ALTER TABLE ${name} ADD organization_id BIGINT UNSIGNED NULL`);
      }
      if (!(await hasColumn(db, "live_manual_lots", "organization_id"))) {
        await db.query("ALTER TABLE live_manual_lots ADD organization_id BIGINT UNSIGNED NULL");
      }
    },
    down: async (db) => {
      for (const name of [...liveTables.map(([, table]) => table), "live_manual_lots"]) {
        if (await hasColumn(db, name, "organization_id")) await db.query(`ALTER TABLE ${name} DROP COLUMN organization_id`);
      }
    },
  },
  {
    // Repeat-safe bidding and the indexes used by the live room. No existing row is changed.
    id: "0034_add_bid_request_key_and_indexes",
    up: async (db) => {
      if (!(await hasColumn(db, "live_bids", "request_key"))) {
        await db.query("ALTER TABLE live_bids ADD request_key VARCHAR(36) NULL, ADD UNIQUE KEY live_bids_request (user_id, request_key)");
      }
      for (const [tableName, index, columns] of liveIndexes) {
        const [found] = await db.query<RowDataPacket[]>(`SHOW INDEX FROM ${tableName} WHERE Key_name = '${index}'`);
        if (!found.length) await db.query(`ALTER TABLE ${tableName} ADD INDEX ${index} (${columns})`);
      }
    },
    down: async (db) => {
      for (const [tableName, index] of liveIndexes) {
        const [found] = await db.query<RowDataPacket[]>(`SHOW INDEX FROM ${tableName} WHERE Key_name = '${index}'`);
        if (found.length) await db.query(`ALTER TABLE ${tableName} DROP INDEX ${index}`);
      }
      if (await hasColumn(db, "live_bids", "request_key")) {
        await db.query("ALTER TABLE live_bids DROP INDEX live_bids_request, DROP COLUMN request_key");
      }
    },
  },
  {
    // Authoritative per-session state with monotonic versions for bid correctness and reconnect sync.
    id: "0035_live_auction_state_and_versions",
    up: async (db) => {
      await table("live_auction_state", `session_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL,
        organization_id BIGINT UNSIGNED NULL, state_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
        round_id BIGINT UNSIGNED NULL, round_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
        status VARCHAR(10) NOT NULL DEFAULT 'none', auction_status VARCHAR(12) NOT NULL DEFAULT 'ready',
        current_lot_source VARCHAR(8) NULL, current_lot_id BIGINT UNSIGNED NULL,
        highest_bid_id BIGINT UNSIGNED NULL, highest_amount DECIMAL(15,2) NULL, highest_user_id BIGINT UNSIGNED NULL,
        bid_count INT UNSIGNED NOT NULL DEFAULT 0, next_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        winner_user_id BIGINT UNSIGNED NULL, delivery_mode VARCHAR(12) NOT NULL DEFAULT 'livekit',
        UNIQUE KEY live_auction_state_session (session_id), KEY live_auction_state_auction (auction_id, state_version)`)(db);
      const roundColumns: [string, string][] = [
        ["version", "BIGINT UNSIGNED NOT NULL DEFAULT 0"],
        ["highest_bid_id", "BIGINT UNSIGNED NULL"],
        ["highest_amount", "DECIMAL(15,2) NULL"],
        ["highest_user_id", "BIGINT UNSIGNED NULL"],
        ["bid_count", "INT UNSIGNED NOT NULL DEFAULT 0"],
        ["next_amount", "DECIMAL(15,2) NULL"],
      ];
      for (const [columnName, definition] of roundColumns) {
        if (!(await hasColumn(db, "live_lot_rounds", columnName))) {
          await db.query(`ALTER TABLE live_lot_rounds ADD COLUMN ${columnName} ${definition}`);
        }
      }
      if (!(await hasColumn(db, "live_sessions", "state_version"))) {
        await db.query("ALTER TABLE live_sessions ADD state_version BIGINT UNSIGNED NOT NULL DEFAULT 0");
      }
    },
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_auction_state");
    },
  },
  {
    // Durable idempotency for accepted and rejected bids, with the quoted figures returned to the bidder.
    id: "0036_live_bid_requests",
    up: table("live_bid_requests", `session_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL,
      round_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL, request_key VARCHAR(36) NOT NULL,
      amount DECIMAL(15,2) NOT NULL, outcome VARCHAR(10) NOT NULL, reason VARCHAR(20) NULL,
      highest_amount DECIMAL(15,2) NULL, next_amount DECIMAL(15,2) NULL, response_version BIGINT UNSIGNED NULL,
      organization_id BIGINT UNSIGNED NULL,
      UNIQUE KEY live_bid_requests_key (user_id, request_key),
      KEY live_bid_requests_session (session_id, created_at, id),
      KEY live_bid_requests_round (round_id, created_at, id),
      KEY live_bid_requests_auction_user (auction_id, user_id, created_at)`),
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_bid_requests");
    },
  },
  {
    // Indexes and shared coordination tables for high-concurrency bidding and viewer polling.
    id: "0037_live_indexes_and_limits",
    up: async (db) => {
      for (const [tableName, index, columns] of performanceIndexes) {
        if (!(await hasIndex(db, tableName, index))) await db.query(`ALTER TABLE ${tableName} ADD INDEX ${index} (${columns})`);
      }
      await table("live_rate_limits", `scope VARCHAR(24) NOT NULL, subject_key VARCHAR(128) NOT NULL,
        window_start DATETIME NOT NULL, hits INT UNSIGNED NOT NULL DEFAULT 0, organization_id BIGINT UNSIGNED NULL,
        UNIQUE KEY live_rate_limits_scope_subject (scope, subject_key, window_start), KEY live_rate_limits_window (window_start)`)(db);
      await table("live_metrics", `session_id BIGINT UNSIGNED NULL, metric VARCHAR(40) NOT NULL,
        value DECIMAL(18,2) NOT NULL, details TEXT NULL, organization_id BIGINT UNSIGNED NULL,
        KEY live_metrics_name_time (metric, created_at), KEY live_metrics_session_time (session_id, created_at)`)(db);
    },
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_metrics");
      await db.query("DROP TABLE IF EXISTS live_rate_limits");
      for (const [tableName, index] of performanceIndexes) {
        if (await hasIndex(db, tableName, index)) await db.query(`ALTER TABLE ${tableName} DROP INDEX ${index}`);
      }
    },
  },
  {
    // Viewer presence heartbeats and CDN stream session audit.
    id: "0038_live_viewer_heartbeats",
    up: async (db) => {
      await table("live_viewer_heartbeats", `session_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
        last_seen_at DATETIME NOT NULL, delivery_mode VARCHAR(12) NOT NULL DEFAULT 'livekit', organization_id BIGINT UNSIGNED NULL,
        UNIQUE KEY live_viewer_heartbeats_session_user (session_id, user_id),
        KEY live_viewer_heartbeats_seen (session_id, last_seen_at)`)(db);
      await table("live_stream_sessions", `session_id BIGINT UNSIGNED NOT NULL, auction_id BIGINT UNSIGNED NOT NULL,
        delivery_mode VARCHAR(12) NOT NULL, hls_url VARCHAR(500) NULL, started_at DATETIME NOT NULL, ended_at DATETIME NULL,
        peak_viewers INT UNSIGNED NOT NULL DEFAULT 0, organization_id BIGINT UNSIGNED NULL,
        KEY live_stream_sessions_session (session_id, started_at), KEY live_stream_sessions_auction (auction_id, started_at)`)(db);
    },
    down: async (db) => {
      await db.query("DROP TABLE IF EXISTS live_stream_sessions");
      await db.query("DROP TABLE IF EXISTS live_viewer_heartbeats");
    },
  },
  {
    // One amount per round, enforced by the database as the final concurrency safeguard.
    id: "0039_live_bids_round_amount_unique",
    up: async (db) => {
      if (!(await hasIndex(db, "live_bids", "live_bids_round_amount"))) {
        await db.query("ALTER TABLE live_bids ADD UNIQUE KEY live_bids_round_amount (round_id, amount)");
      }
    },
    down: async (db) => {
      if (await hasIndex(db, "live_bids", "live_bids_round_amount")) {
        await db.query("ALTER TABLE live_bids DROP INDEX live_bids_round_amount");
      }
    },
  },
  // 0040-0043 run their files in /migrations. All are safe to repeat.
  { id: "0040_winner_followups", up: sqlFile("0040_winner_followups") },
  { id: "0041_email_queue", up: sqlFile("0041_email_queue") },
  {
    id: "0042_email_previous_schedule",
    up: async (db) => {
      if (!(await hasColumn(db, "email_queue", "previous_at"))) await sqlFile("0042_email_previous_schedule")(db);
    },
  },
  { id: "0043_email_optouts", up: sqlFile("0043_email_optouts") },
  {
    // Keeps existing tables and rows; only creates what is missing.
    id: "0044_email_sms_logs",
    up: async (db) => {
      const logs: Record<string, Record<string, string>> = {
        email_logs: { user_id: "INT NULL", email: "VARCHAR(150) NULL", subject: "VARCHAR(255) NULL", status: "VARCHAR(10) NULL",
          remarks: "TEXT NULL", created_at: "TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP" },
        sms_logs: { user_id: "INT NULL", phone: "VARCHAR(20) NULL", message: "TEXT NULL", status: "VARCHAR(10) NULL",
          remarks: "TEXT NULL", raw_response: "TEXT NULL", created_at: "TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP" },
      };
      for (const [name, columns] of Object.entries(logs)) {
        const list = Object.entries(columns).map(([column, type]) => `${column} ${type}`).join(", ");
        await db.query(`CREATE TABLE IF NOT EXISTS ${name} (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, ${list}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
        for (const [column, type] of Object.entries(columns)) {
          if (!(await hasColumn(db, name, column))) await db.query(`ALTER TABLE ${name} ADD COLUMN ${column} ${type}`);
        }
        // latin1 cannot store Chinese subjects or messages.
        await db.query(`ALTER TABLE ${name} CONVERT TO CHARACTER SET utf8mb4`);
      }
    },
  },
  {
    // The admin bid ledger reads every auction newest first. Indexes only; no row is changed.
    id: "0045_admin_bid_indexes",
    up: async (db) => {
      for (const [tableName, index, columns] of adminBidIndexes) {
        if (!(await hasIndex(db, tableName, index))) await db.query(`ALTER TABLE ${tableName} ADD INDEX ${index} (${columns})`);
      }
    },
    down: async (db) => {
      for (const [tableName, index] of adminBidIndexes) {
        if (await hasIndex(db, tableName, index)) await db.query(`ALTER TABLE ${tableName} DROP INDEX ${index}`);
      }
    },
  },
];

async function executedIds(db: PoolConnection): Promise<Set<string>> {
  const [tables] = await db.query<RowDataPacket[]>("SHOW TABLES LIKE 'schema_migrations'");
  if (!tables.length) return new Set();
  const [rows] = await db.query<RowDataPacket[]>("SELECT id FROM schema_migrations");
  return new Set(rows.map((row) => String(row.id)));
}

export async function getStatus() {
  const db = await getPool().getConnection();
  try {
    const done = await executedIds(db);
    return migrations.map(({ id }) => ({ id, done: done.has(id) }));
  } finally {
    db.release();
  }
}

// Runs work while holding the migration lock.
async function locked(work: (db: PoolConnection) => Promise<void>): Promise<"success" | "busy" | "failed"> {
  const db = await getPool().getConnection();
  let held = false;
  try {
    const [rows] = await db.query<RowDataPacket[]>("SELECT GET_LOCK('gemex_migrations', 0) AS ok");
    held = Number(rows[0].ok) === 1;
    if (!held) return "busy";
    await work(db);
    return "success";
  } catch (error) {
    await db.rollback();
    console.error("Migration failed:", (error as { code?: string }).code);
    return "failed";
  } finally {
    if (held) await db.query("SELECT RELEASE_LOCK('gemex_migrations')");
    db.release();
  }
}

export const runMigrations = () => locked(async (db) => {
  const done = await executedIds(db);
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;
    // MySQL commits table changes immediately, so keep each migration small and repeatable.
    await db.beginTransaction();
    await migration.up(db);
    await db.execute("INSERT INTO schema_migrations (id) VALUES (?)", [migration.id]);
    await db.commit();
  }
});

// Undoes the newest completed migration, if it has a down step.
export const rollbackLast = () => locked(async (db) => {
  const done = await executedIds(db);
  const last = [...migrations].reverse().find((migration) => done.has(migration.id));
  if (!last?.down) return;
  await last.down(db);
  await db.execute("DELETE FROM schema_migrations WHERE id = ?", [last.id]);
});
