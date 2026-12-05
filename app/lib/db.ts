import "server-only";
import { Resolver, lookup as systemLookup } from "node:dns";
import { connect as createTcpConnection, type LookupFunction } from "node:net";
import { isIP } from "node:net";
import mysql from "mysql2/promise";

const port =
  process.env.DB_PORT === undefined ? 4000 : Number(process.env.DB_PORT);
const host = process.env.DB_HOST?.trim();

if (!host) {
  throw new Error("DB_HOST is required.");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("DB_PORT must be an integer between 1 and 65535.");
}

const dnsServers =
  process.env.DB_DNS_SERVERS?.split(",").map((server) => server.trim()).filter(Boolean) ?? [];
const resolver = dnsServers.length ? new Resolver() : null;

if (resolver) {
  if (dnsServers.some((server) => !isIP(server))) {
    throw new Error("DB_DNS_SERVERS must contain comma-separated IP addresses.");
  }
  resolver.setServers(dnsServers);
}

const ca = process.env.DB_SSL_CA?.replace(/\\n/g, "\n");
const lookupDatabaseHost: LookupFunction = (hostname, options, callback) => {
  if (!resolver) {
    systemLookup(hostname, options, callback);
    return;
  }

  resolver.resolve4(hostname, (resolveError, addresses) => {
    if (resolveError || !addresses.length) {
      systemLookup(hostname, options, callback);
      return;
    }

    const resolvedAddresses = addresses.map((address) => ({ address, family: 4 as const }));
    if (options.all) {
      callback(null, resolvedAddresses);
    } else {
      callback(null, resolvedAddresses[0].address, 4);
    }
  });
};

const stream = resolver
  ? () =>
      createTcpConnection({
        host,
        port,
        lookup: lookupDatabaseHost,
      })
  : undefined;

const pool = mysql.createPool({
  host,
  port,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    minVersion: "TLSv1.2",
    rejectUnauthorized: true,
    verifyIdentity: true,
    ...(typeof host === "string" ? { servername: host } : {}),
    ...(ca ? { ca } : {}),
  },
  waitForConnections: true,
  connectionLimit: 10,
  connectTimeout: 30_000,
  ...(stream ? { stream } : {}),
});

export default pool;