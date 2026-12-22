import { db } from "../../store";
import { searchProvider } from "../../../runtime/config";
export const dynamic="force-dynamic";
export async function GET() {
  try {
    const now=Date.now(),store=db();
    const research=!!store.prepare("SELECT 1 FROM heartbeat WHERE stamp>?").get(now-20000);
    const analyst=!!store.prepare("SELECT 1 FROM ai_health WHERE stamp>?").get(now-30000);
    return Response.json({status:research&&analyst?"ready":"starting",research,analyst,search:searchProvider()},{status:research&&analyst?200:503,headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({status:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
