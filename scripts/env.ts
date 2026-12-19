/** Import this first in a script: loads .env.local before any module reads process.env. */
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
