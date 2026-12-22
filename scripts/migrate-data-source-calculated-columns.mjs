import mysql from "mysql2/promise";

const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

try {
  const [columns] = await connection.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'data_source_column'
        AND column_name IN ('data_type', 'formula')`,
  );
  const type = columns.find((column) => column.name === "data_type")?.type;
  if (!/^enum\('[a-z_]+'(?:,'[a-z_]+')*\)$/i.test(type ?? "")) {
    throw new Error("Expected data_source_column.data_type to be an ENUM. Run the data sources setup first.");
  }

  const changes = [];
  if (!type.includes("'calculated'")) {
    const widened = `${type.slice(0, -1)},'calculated')`;
    changes.push(`MODIFY COLUMN data_type ${widened} NOT NULL DEFAULT 'text'`);
  }
  if (!columns.some((column) => column.name === "formula")) {
    changes.push("ADD COLUMN formula VARCHAR(500) NULL AFTER options");
  }

  if (changes.length > 0) {
    await connection.query(`ALTER TABLE data_source_column ${changes.join(", ")}`);
  }

  const [entryColumns] = await connection.query(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'data_source_entry'
        AND column_name = 'calculated_values'`,
  );
  if (entryColumns.length === 0) {
    await connection.query("ALTER TABLE data_source_entry ADD COLUMN calculated_values JSON NULL AFTER values_json");
  }
  console.log(changes.length > 0 || entryColumns.length === 0
    ? "Calculated columns are ready."
    : "Calculated columns are already available.");
} finally {
  await connection.end();
}
