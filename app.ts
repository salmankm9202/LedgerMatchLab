import '@angular/compiler'
import {Component,signal,computed} from '@angular/core'
import {bootstrapApplication} from '@angular/platform-browser'
import config from './settings.json'
import {demo,save,csv,historyList,readReport,submit,downloadExample} from './data.js'

@Component({
  standalone:true,
  selector:'app-root',
  template:`
    <header><strong><i>◩</i> {{config.name}}</strong><span class="pill">{{demo?'Synthetic examples':'Connected API'}} · Angular</span>
    <button (click)="sample()">Sample CSV ↓</button></header>
    <h1>{{config.title}}</h1>
    @if(demo){
      <p>Explore precomputed reports. Run the API locally to analyze your own data.</p>
    } @else {
      <form (submit)="run($event)">
        <label>CSV · blank uses sample<input type="file" name="trace" accept=".csv"></label>
        <label>{{config.setting}}<input name="setting" type="number" [min]="config.min" [max]="config.max" [step]="config.step" [value]="config.default" required></label>
        
        <button class="primary" [disabled]="busy()">{{busy()?'Analyzing…':'Run analysis'}}</button>
      </form>
    }
    @if(error()){<p role="alert">{{error()}}</p>}
    @if(report();as data){
      <div class="row panel">
        <label>Saved reports<select [value]="id()" (change)="open(+$any($event.target).value)">
          @for(run of runs();track run.id){
            <option [value]="run.id" [selected]="run.id===id()">#{{run.id}} · {{run.name || run.utc}} · {{run.verdict || run.setting}}</option>
          }
        </select></label>
        <small>{{config.setting}} · {{data.setting ?? data.tolerance}}</small>
        <button (click)="download()">JSON report ↓</button>
      </div>
      <div class="kpis">
  @for(item of metrics();track item[0]){<div><small>{{item[0]}}</small><b>{{item[1]}}</b></div>}
</div>
<div class="split">
  <article><h2>Reconciliation by status</h2>
    @for(item of data.chart;track item[0]){
      <div class="bar"><b>{{item[0]}}</b><span><em [style.width.%]="100*item[1]/data.rows.length"></em></span>{{item[1]}}</div>
    }
    <p>Repeated references in one currency require review even if the totals match.</p>
  </article>
  <article><h2>Review queue</h2>
    <div class="detail"><b>{{pending()}} open exceptions</b>
      <p>{{reviewed().size}} marked reviewed on this device</p></div>
    <p>Review flags are stored in this browser for this report. Export a copy for your records. No ledger entries are changed.</p>
  </article>
</div>
<article>
  <div class="row">
    <input type="search" aria-label="Find reference" placeholder="Find reference" [value]="query()" (input)="query.set($any($event.target).value)">
    <select aria-label="Status" [value]="status()" (change)="status.set($any($event.target).value)">
      <option>All</option><option>Pending</option><option>Reviewed</option>
      @for(item of data.chart;track item[0]){<option>{{item[0]}}</option>}
    </select>
    <select aria-label="Currency" [value]="currency()" (change)="currency.set($any($event.target).value)">
      <option value="">All currencies</option>
      @for(unit of units();track unit){<option>{{unit}}</option>}
    </select>
    <button (click)="exportRows()">Export filtered CSV</button>
  </div>
  <p>{{visible().length}} results · Net = bank minus ledger, in each row’s currency.</p>
  <div class="scroll"><table><thead><tr>
    @for(c of data.columns;track c){<th>{{c}}</th>}<th>Review</th>
  </tr></thead><tbody>
    @for(row of visible();track key(row)){
      <tr>@for(cell of row;track $index){<td>{{cell}}</td>}
        <td>@if(row[5]!=='Matched'){
          <button (click)="toggle(row)" [class.active]="reviewed().has(key(row))">{{reviewed().has(key(row))?'Reviewed':'Mark reviewed'}}</button>
        }</td></tr>
    }
  </tbody></table></div>
</article>

    }
  `
})
class Workspace {
  config=config
  demo=demo
  sample=downloadExample
  id=signal(0)
  runs=signal<any[]>([])
  report=signal<any>(null)
  busy=signal(false)
  error=signal('')
  private ticket=0
  constructor(){this.refresh().catch(e=>this.error.set(e.message))}
  async refresh(id?:number){
    const runs=await historyList()
    this.runs.set(runs)
    if(runs.length)await this.open(id??runs[0].id)
  }
  async open(id:number){
    const version=++this.ticket
    try{
      const data=await readReport(id)
      if(version!==this.ticket)return
      this.error.set('')
      this.id.set(id)
      this.report.set(data)
      this.reset()
    }catch(e:any){this.error.set(e.message)}
  }
  async run(event:Event){
    event.preventDefault()
    const fields=(event.currentTarget as HTMLFormElement).elements as any
    this.busy.set(true)
    try{
      const r=await submit(fields.trace.files[0],+fields.setting.value,fields.label?.value.trim(),+fields.hold?.value)
      await this.refresh(r.id)
    }catch(e:any){this.error.set(e.message)}
    finally{this.busy.set(false)}
  }
  download(){save(JSON.stringify(this.report(),null,2),'report-'+this.id()+'.json','application/json')}
    query=signal('')
  status=signal('All')
  currency=signal('')
  reviewed=signal(new Set<string>())
  metrics=computed(()=>Object.entries(this.report().metrics))
  units=computed(()=>Array.from(new Set(this.report().rows.map((r:any)=>r[1]))))
  pending=computed(()=>this.report().metrics.Exceptions-this.reviewed().size)
  visible=computed(()=>this.report().rows.filter((r:any)=>{
    const checked=this.reviewed().has(this.key(r))
    return (!this.currency()||this.currency()===r[1]) &&
      r[0].includes(this.query().trim().toUpperCase()) &&
      (this.status()==='All'||this.status()===r[5]||
      (this.status()==='Pending'&&r[5]!=='Matched'&&!checked)||
      (this.status()==='Reviewed'&&checked))
  }))
  key(row:any){return JSON.stringify(row)}
  storage(){return 'LedgerMatchLab:'+this.id()+':'+this.report().setting}
  reset(){
    this.query.set('');this.status.set('All');this.currency.set('')
    let stored=new Set<string>()
    try{stored=new Set(JSON.parse(localStorage.getItem(this.storage())||'[]'))}catch{}
    this.reviewed.set(new Set<string>(this.report().rows.filter((r:any)=>r[5]!=='Matched'&&stored.has(this.key(r))).map((r:any)=>this.key(r))))
  }
  toggle(row:any){
    const next=new Set(this.reviewed()),key=this.key(row)
    if(next.has(key))next.delete(key)
    else next.add(key)
    this.reviewed.set(next)
    try{localStorage.setItem(this.storage(),JSON.stringify([...next]))}
    catch{this.error.set('Storage unavailable. Export before leaving this page.')}
  }
  exportRows(){
    csv([...this.report().columns,'Reviewed'],this.visible().map((r:any)=>[...r,this.reviewed().has(this.key(r))?'yes':'no']))
  }

}
bootstrapApplication(Workspace).catch(console.error)
