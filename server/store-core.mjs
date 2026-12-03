export function calculateStoreCoupon(coupon, subtotalCents, productId, now = Date.now()) {
  if (!coupon || coupon.active !== true) throw Object.assign(new Error('Cupom inválido ou inativo.'), { status:400 });
  if (coupon.startsAt && coupon.startsAt > now) throw Object.assign(new Error('Este cupom ainda não está ativo.'), { status:400 });
  if (coupon.endsAt && coupon.endsAt < now) throw Object.assign(new Error('Este cupom expirou.'), { status:400 });
  if (coupon.productIds?.length && !coupon.productIds.includes(productId)) throw Object.assign(new Error('Este cupom não se aplica a esse produto.'), { status:400 });
  if (subtotalCents < (coupon.minimumCents || 0)) throw Object.assign(new Error('O valor mínimo para este cupom não foi atingido.'), { status:400 });
  if (Number.isInteger(coupon.maxUses) && (coupon.usedCount || 0) + (coupon.reservedCount || 0) >= coupon.maxUses) throw Object.assign(new Error('Este cupom atingiu o limite de usos.'), { status:409 });
  let discountCents = coupon.type === 'percent' ? Math.floor(subtotalCents * coupon.value / 100) : coupon.type === 'fixed' ? coupon.value : 0;
  if (!Number.isSafeInteger(discountCents) || discountCents < 1 || discountCents >= subtotalCents) throw Object.assign(new Error('O desconto aplicado precisa deixar um saldo maior que zero.'), { status:400 });
  return { discountCents, amountCents:subtotalCents-discountCents };
}

export function couponConfiguration(input, now = Date.now()) {
  const code=String(input.code||'').trim().toUpperCase(),type=input.type==='percent'?'percent':input.type==='fixed'?'fixed':null,value=Number(input.value),minimumCents=Number(input.minimumCents||0),maxUses=input.maxUses===''||input.maxUses==null?null:Number(input.maxUses),startsAt=input.startsAt?Date.parse(input.startsAt):null,endsAt=input.endsAt?Date.parse(input.endsAt):null,productIds=Array.isArray(input.productIds)?[...new Set(input.productIds.filter(x=>typeof x==='string'&&x.length<=120))]:[];
  if(!/^[A-Z0-9_-]{3,32}$/.test(code)||!type)throw Object.assign(new Error('Código ou tipo de cupom inválido.'),{status:400});
  if(!Number.isSafeInteger(value)||value<1||(type==='percent'&&value>99)||(type==='fixed'&&value>99999999))throw Object.assign(new Error('Valor do cupom inválido.'),{status:400});
  if(!Number.isSafeInteger(minimumCents)||minimumCents<0||minimumCents>99999999)throw Object.assign(new Error('Valor mínimo inválido.'),{status:400});
  if(maxUses!==null&&(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>10000000))throw Object.assign(new Error('Limite de usos inválido.'),{status:400});
  if(startsAt!==null&&(!Number.isFinite(startsAt)||startsAt<0)||endsAt!==null&&(!Number.isFinite(endsAt)||endsAt<now)||startsAt&&endsAt&&endsAt<=startsAt)throw Object.assign(new Error('Período do cupom inválido.'),{status:400});
  return {code,type,value,minimumCents,maxUses,startsAt,endsAt,productIds,active:input.active!==false};
}
