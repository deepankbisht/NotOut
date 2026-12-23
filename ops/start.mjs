import {checkConfig} from "./checks.mjs";
import {applyCapacity} from "./capacity.mjs";

checkConfig(process.env);
applyCapacity(process.env);
const port = process.argv[2];
if (!["3000", "3101", "3102"].includes(port)) throw new Error("Invalid service port");
process.env.NODE_ENV = "production";
process.env.HOSTNAME = "127.0.0.1";
process.env.PORT = port;
if (port === "3000") await import("../server.js");
else await import("../generated/api.cjs");
