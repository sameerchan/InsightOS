import { parseDocument } from "htmlparser2";
import { hasChildren, isTag, type AnyNode, type Element } from "domhandler";

export const document = (html:string) => parseDocument(html);
export const hasClass = (node:Element,name:string) => (node.attribs.class??"").split(/\s+/).includes(name);
export function children(node:AnyNode|undefined,predicate:(el:Element)=>boolean) {
  return node&&hasChildren(node)?node.children.filter((n):n is Element=>isTag(n)&&predicate(n)):[];
}
export function elements(root:AnyNode|undefined,predicate:(el:Element)=>boolean,limit=100000) {
  const result:Element[]=[];
  const stack=root&&hasChildren(root)?[...root.children].reverse():[];
  let visited=0;
  while(stack.length&&result.length<limit){
    if(++visited>200000)throw Error("HTML page contains too many nodes.");
    const node=stack.pop()!;
    if(isTag(node)&&predicate(node))result.push(node);
    if(hasChildren(node))for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]);
  }
  return result;
}
const blocks=new Set(["p","br","h1","h2","h3","h4","li","div","tr","article","section"]);
export function textOf(root:AnyNode|undefined,skip:(el:Element)=>boolean=()=>false,lines=false) {
  const stack:(AnyNode|string)[]=root?[root]:[],parts:string[]=[];
  let count=0;
  while(stack.length){
    if(++count>200000)throw Error("HTML page contains too many nodes.");
    const node=stack.pop()!;
    if(typeof node==="string"){parts.push(node);continue;}
    if(isTag(node)&&skip(node))continue;
    if(node.type==="text")parts.push(node.data);
    if(hasChildren(node)){
      if(lines&&isTag(node)&&blocks.has(node.name))stack.push("\n");
      for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]);
    }
  }
  return parts.join("");
}
