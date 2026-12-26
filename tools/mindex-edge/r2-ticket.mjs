// Test-only Worker route. The caller must supply verified per-service authorization.
// Do not mount on the public app or forward the signed query to logs.
import {AwsV4Signer} from 'aws4fetch';
const host='b69a97186296f577c292b0cfce481aea.r2.cloudflarestorage.com';
const bucket='mindex-contract-lab-141';
const reject=status=>new Response(null,{status});
export async function issueUpload(request,env,authorize){
 if(request.method!=='POST'||!env.SIGN_ORIGIN||request.headers.get('Origin')!==env.SIGN_ORIGIN)return reject(403);
 if(request.headers.get('content-type')!=='application/json'||!(Number(request.headers.get('content-length'))>0&&Number(request.headers.get('content-length'))<=1024))return reject(400);
 const data=await request.json().catch(()=>null);
 const {path,size,type}=data||{};
 const match=typeof path==='string'&&/^services\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/\d{13}-lab\.mp4$/.exec(path);
 if(!match||type!=='video/mp4'||!Number.isSafeInteger(size)||size<=0||size>52428800)return reject(400);
 if(!authorize||await authorize(request,match[1],match[2])!==true)return reject(403);
 if(!env.TEST_R2_ID||!env.TEST_R2_SECRET)return reject(503);
 const signer=new AwsV4Signer({service:'s3',region:'auto',accessKeyId:env.TEST_R2_ID,secretAccessKey:env.TEST_R2_SECRET,
  url:'https://'+host+'/'+bucket+'/'+path+'?X-Amz-Expires=300',method:'PUT',signQuery:true,allHeaders:true,
  headers:{'content-type':type,'content-length':String(size),'if-none-match':'*'}});
 const {url}=await signer.sign();
 return Response.json({url:String(url)},{headers:{'cache-control':'private, no-store'}});
}
