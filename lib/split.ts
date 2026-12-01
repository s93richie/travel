export const splitCurrencies = ["TWD","JPY","KRW","USD","EUR","HKD","CNY","SGD","THB","VND","MYR","AUD","CAD","GBP","CHF","NZD","IDR","PHP"] as const;
export const expenseCategories = ["交通","飲食","住宿","購物","門票","其他"] as const;
export type SplitCurrency = typeof splitCurrencies[number];
export type SplitMember = {id:string;name:string;active:number};
export type SplitShare = {id:string;amount:number};
export type SplitExpense = {
  id:string;title:string;category:string;spentOn:string;currency:SplitCurrency;amountMinor:number;amountTwd:number;
  rate:string;rateDate:string;capturedAt:number;rateSource:"twd"|"frankfurter"|"manual";payerId:string|null;shares:SplitShare[];
};
export type SplitData = {members:SplitMember[];expenses:SplitExpense[];role:"admin"|"edit"|"view"};

export const digitsFor = (currency:SplitCurrency) => ["TWD","JPY","KRW","VND"].includes(currency)?0:2;
export const taipeiToday = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export const twd = (amount:number) => "NT$"+new Intl.NumberFormat("zh-TW").format(amount);
export const originalAmount = (amount:number,currency:SplitCurrency) => currency+" "+new Intl.NumberFormat("zh-TW",{
  maximumFractionDigits:digitsFor(currency),
}).format(amount/10**digitsFor(currency));

export function amountMinor(value:string,currency:SplitCurrency) {
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(value))return null;
  const [whole,decimal=""]=value.split(".");
  const digits=digitsFor(currency);
  if(decimal.length>digits)return null;
  const amount=Number(whole)*10**digits+Number(decimal.padEnd(digits,"0"));
  return amount>0&&amount<=1_000_000_000*10**digits?amount:null;
}

export function convertToTwd(minor:number,currency:SplitCurrency,rate:string) {
  if(!/^\d{1,7}(?:\.\d{1,10})?$/.test(rate))return null;
  const [whole,decimal=""]=rate.split(".");
  const rateUnits=BigInt(whole+decimal);
  const divisor=BigInt(10)**BigInt(decimal.length+digitsFor(currency));
  const total=Number((BigInt(minor)*rateUnits+divisor/BigInt(2))/divisor);
  return total>0&&total<=1_000_000_000&&rateUnits>BigInt(0)?total:null;
}

export function apportion(total:number,ids:string[]):SplitShare[] {
  const base=Math.floor(total/ids.length);
  const remainder=total%ids.length;
  return ids.map((id,index)=>({id,amount:base+(index<remainder?1:0)}));
}

export function summarize(members:SplitMember[],expenses:SplitExpense[]) {
  const people=new Map(members.map(person=>[person.id,{...person,paid:0,share:0,balance:0}]));
  let total=0;
  for(const expense of expenses) {
    total+=expense.amountTwd;
    if(!expense.payerId||!expense.shares.length)continue;
    const payer=people.get(expense.payerId);
    if(payer)payer.paid+=expense.amountTwd;
    for(const share of expense.shares) {
      const person=people.get(share.id);
      if(person)person.share+=share.amount;
    }
  }
  const balances=[...people.values()].map(person=>({...person,balance:person.paid-person.share}));
  const payable=balances.filter(p=>p.balance<0).map(p=>({id:p.id,amount:-p.balance})).sort((a,b)=>b.amount-a.amount);
  const receivable=balances.filter(p=>p.balance>0).map(p=>({id:p.id,amount:p.balance})).sort((a,b)=>b.amount-a.amount);
  const transfers:{from:string;to:string;amount:number}[]=[];
  let debtor=0,creditor=0;
  while(debtor<payable.length&&creditor<receivable.length) {
    const from=payable[debtor],to=receivable[creditor];
    const amount=Math.min(from.amount,to.amount);
    transfers.push({from:from.id,to:to.id,amount});
    from.amount-=amount;to.amount-=amount;
    if(!from.amount)debtor++;
    if(!to.amount)creditor++;
  }
  return {total,balances,transfers};
}
