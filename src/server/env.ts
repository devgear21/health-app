import "server-only";
import { parseEnvironment } from "@/domain/deployment/environment";

export const env = parseEnvironment(process.env);
