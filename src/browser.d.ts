declare const chrome: {
 runtime: {getURL(path:string):string;onMessage: {addListener(cb:(m:{type?:string;command?:string;groupKey?:string;value?:boolean;request?:unknown;reportId?:unknown},sender:unknown,reply:(value:unknown)=>void)=>void|boolean):void};sendMessage(message:unknown):Promise<any>};
 storage: {session: {get(keys:string[]):Promise<Record<string,unknown>>;set(items:Record<string,unknown>):Promise<void>;remove(key:string):Promise<void>};onChanged: {addListener(cb: (changes: Record<string, {newValue?: unknown}>, area: string) => void): void};local: {get(keys:string[]):Promise<Record<string,unknown>>;set(items:Record<string,unknown>):Promise<void>}};
 permissions: {request(options:{origins:string[]}):Promise<boolean>};
 tabs: {
  onRemoved: { addListener(cb:(id:number)=>void):void };
  create(options:{url:string}):Promise<unknown>;
  query(options:{active:boolean;currentWindow:boolean}):Promise<Array<{id?:number}>>;
  sendMessage(id:number,message:{type:string;command:string;groupKey?:string;value?:boolean},options:{frameId:number}):Promise<unknown>;
 };
};
declare const __ANALYSIS_API_URL__: string;
