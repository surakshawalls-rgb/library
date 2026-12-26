const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const page=await browser.newPage();
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='localhost'?r.continue():r.abort());
 const base='http://localhost:4200';
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 const go=async tab=>{await page.goto(base+'/study/'+tab);await page.locator('main .hero').waitFor()};
 await page.goto(base);
 console.log((await page.locator('body').innerText()).slice(0,240),errors);
 await page.locator('.study-link').click();
 await click('+ New event');
 await page.getByLabel('Title').fill('Math revision');
 await page.locator('[name=day]').fill('2026-12-26');
 await page.locator('[name=repeat]').selectOption('weekly');
 await click('Save');
 await page.locator('article').waitFor();
 await page.getByLabel('Jump to date').fill('2027-01-02');
 await page.getByText('Math revision').waitFor();
 await go('diary');
 await click('+ New note');
 await page.getByLabel('Title').fill('Practice');
 await page.getByLabel('Details').fill('Mock exam');
 await click('Save');
 await page.locator('article').waitFor();
 await page.reload();
 await page.getByText('Mock exam').waitFor();
 await page.locator('article button').filter({hasText:'Archive'}).click();
 await page.locator('article').waitFor({state:'hidden'});
 await click('Archive');
 await page.locator('article button').filter({hasText:'Trash'}).click();
 await page.locator('article').waitFor({state:'hidden'});
 await click('Trash');
 await click('Restore');
 await click('Notes');
 await page.getByText('Mock exam').waitFor();
 await go('calculator');
 for(const k of ['2','+','3','×','4','='])await click(k);
 assert.ok((await page.locator('output').textContent()).endsWith('14'));
 await page.reload();
 await click('View history');
 await page.getByText('2+3*4 = 14').waitFor();
 for(const tab of ['calendar','diary','calculator']){
 await go(tab);
 for(const width of [320,390,768,1280]){
 await page.setViewportSize({width,height:844});
 await page.screenshot({path:'dist/screenshots/'+tab+'-'+width+'.png',fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' '+width);
 }}
 assert.deepEqual(errors,[]);
 console.log('PASS recurrence, persisted diary, archive/trash/restore, calculator history and 12 layouts');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
