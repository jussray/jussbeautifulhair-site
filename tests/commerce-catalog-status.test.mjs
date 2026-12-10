import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceCatalogResponse } from '../worker/commerceCatalogResponse.mjs';
const catalog=[{id:'example',name:'Example',category:'bundles',image:'/example.webp',variants:[{id:'jbh:example:0',option:'10 inch',price:100,availableForSale:true}],vendor:'private',availableForSale:true}];
test('an outage is not an inventory assertion and exposes no purchasable offers or prices',()=>{
 const result=commerceCatalogResponse({mode:'live',catalog},'jusspay_unavailable',false);
 assert.deepEqual(result.products,[]);
 assert.equal(result.checkoutStatus,'unavailable');
 assert.equal(result.catalogStatus,'approved_configuration_only');
 assert.deepEqual(result.displayProducts,[{id:'example',name:'Example',category:'bundles',image:'/example.webp'}]);
});
test('unconfigured and sandbox catalogs cannot leak display data to an unavailable production catalog',()=>{
 for(const state of [null,{mode:'test',catalog}]){
  const result=commerceCatalogResponse(state,'jusspay_unavailable',false);
  assert.deepEqual(result.displayProducts,[]);
  assert.deepEqual(result.products,[]);
  assert.equal(result.catalogStatus,'unverified');
 }
});
test('verified checkout preserves the existing mode and orderable product contract',()=>{
 const result=commerceCatalogResponse({mode:'live',catalog},'jusspay_unavailable',true);
 assert.equal(result.mode,'live');
 assert.equal(result.checkoutStatus,'ready');
 assert.equal(result.catalogStatus,'verified_for_checkout');
 assert.deepEqual(result.products,catalog);
});
test('legacy mode remains explicit and does not expose unverified offers',()=>{
 const result=commerceCatalogResponse(null,'shopify',false);
 assert.equal(result.mode,'shopify');
 assert.deepEqual(result.products,[]);
 assert.equal(result.checkoutStatus,'unverified');
});
