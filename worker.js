import { httpServerHandler } from "cloudflare:node";
import app from "./api/index.js";

app.listen(3000);
export default httpServerHandler({ port: 3000 });