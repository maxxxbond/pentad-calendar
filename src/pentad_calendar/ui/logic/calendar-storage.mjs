import {parseOrganizer} from './organizer.mjs';
export function parseDocument(name, raw) {
  try {
    if(name!=="organizer")return {ok:false,reason:"invalid"};
    return {ok:true,value:parseOrganizer(JSON.parse(raw))};
  } catch(e) {return {ok:false,reason:"invalid"};}
}
