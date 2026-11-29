import {esc} from './view.js';

const inline=value=>esc(value)
 .replace(/&lt;br\s*\/?&gt;/gi,'<br>')
 .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
 .replace(/\*([^*\n]+)\*/g,'<em>$1</em>');
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(value=>value.trim());
const listItem=line=>line.match(/^\s*(?:(\d+)[.)]|[-+*])\s+(\S.*)$/);
const lineBreak=/^\s*(?:-{3,}|\*{3,})\s*$/;
const heading=/^\s*#{1,6}\s+(.+)$/;

function tableAt(lines,index){
 if(!lines[index]?.includes('|')||!lines[index+1]?.includes('|'))return null;
 const headers=cells(lines[index]), separator=cells(lines[index+1]);
 if(headers.length<2||headers.length!==separator.length||!separator.every(cell=>/^:?-{3,}:?$/.test(cell)))return null;
 return headers;
}

export function renderAgencyResult(markdown){
 const lines=markdown.split(/\r?\n/);
 const blocks=[];
 let i=0;
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()){i++;continue;}
  if(line.trim().startsWith('```')){
   const code=[];
   for(i++;i<lines.length&&!lines[i].trim().startsWith('```');i++)code.push(lines[i]);
   blocks.push('<pre><code>'+esc(code.join('\n'))+'</code></pre>');
   i++;
   continue;
  }
  const headers=tableAt(lines,i);
  if(headers){
   const rows=[];
   for(i+=2;lines[i]?.includes('|')&&cells(lines[i]).length===headers.length;i++){
    rows.push('<tr>'+cells(lines[i]).map(cell=>'<td>'+inline(cell)+'</td>').join('')+'</tr>');
   }
   blocks.push('<div class="agency-result-table" role="region" aria-label="Tabela do resultado" tabindex="0"><table><thead><tr>'+
    headers.map(cell=>'<th scope="col">'+inline(cell)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>');
   continue;
  }
  const item=listItem(line);
  if(item){
   const ordered=Boolean(item[1]),tag=ordered?'ol':'ul',items=[];
   let current=item;
   while(current&&Boolean(current[1])===ordered){
    const parts=[current[2]];
    for(i++;lines[i]&&/^\s{2,}\S/.test(lines[i])&&!listItem(lines[i]);i++)parts.push(lines[i].trim());
    items.push('<li>'+parts.map(inline).join('<br>')+'</li>');
    current=listItem(lines[i]||'');
   }
   blocks.push('<'+tag+(ordered?' start="'+Number(item[1])+'"':'')+'>'+items.join('')+'</'+tag+'>');
   continue;
  }
  const title=line.match(heading);
  if(title){blocks.push('<h3>'+inline(title[1])+'</h3>');i++;continue;}
  if(lineBreak.test(line)){blocks.push('<hr>');i++;continue;}
  const paragraph=[line];
  for(i++;lines[i]?.trim()&&!tableAt(lines,i)&&!listItem(lines[i])&&!heading.test(lines[i])&&!lineBreak.test(lines[i])&&!lines[i].trim().startsWith('```');i++)paragraph.push(lines[i]);
  blocks.push('<p>'+paragraph.map(inline).join('<br>')+'</p>');
 }
 return blocks.join('\n');
}
