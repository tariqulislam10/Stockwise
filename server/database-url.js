export function getDatabaseUrl({ direct = false } = {}) {
  const url = direct
    ? process.env.STOCKWISE_DATABASE_URL || process.env.DATABASE_URL
    : process.env.STOCKWISE_DATABASE_URL_POOLED ||
      process.env.DATABASE_URL_POOLED ||
      process.env.STOCKWISE_DATABASE_URL ||
      process.env.DATABASE_URL;

  if (!url) {
    throw new Error("A PostgreSQL connection URL is required.");
  }

  return url;
}
