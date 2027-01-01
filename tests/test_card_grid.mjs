import assert from "node:assert/strict";
import test from "node:test";
import {canPlaceCard,planCardGrid} from "../nest_panel/render-panel.js";

test("pins reserve blank cells and later overlaps pack into free space",()=>{
  const entries=[
    {index:0,tile:{placement:{row:2,column:2},size:"span3",appearance:{rows:2}}},
    {index:1,tile:{}},
    {index:2,tile:{placement:{row:2,column:4},appearance:{rows:2}}}
  ];
  const planned=planCardGrid(entries,6);
  assert.deepEqual(planned.get(0),{row:2,column:2,width:3,height:2});
  assert.deepEqual(planned.get(1),{row:1,column:1,width:1,height:1});
  assert.deepEqual(planned.get(2),{row:1,column:5,width:1,height:2});
  assert.equal(canPlaceCard(entries,6,0,{row:4,column:3},planned),true);
  assert.equal(canPlaceCard(entries,6,0,{row:4,column:5},planned),false);
  assert.equal(canPlaceCard(entries,6,1,{row:3,column:4},planned),false);
  assert.equal(canPlaceCard(entries,6,1,{row:25,column:4},planned),false);
});

test("reducing column count makes a formerly valid pin flow instead of overflowing",()=>{
  const entries=[{index:0,tile:{placement:{row:2,column:3},size:"span4",appearance:{rows:6}}}];
  assert.deepEqual(planCardGrid(entries,6).get(0),{row:2,column:3,width:4,height:6});
  assert.deepEqual(planCardGrid(entries,2).get(0),{row:1,column:1,width:2,height:6});
});

test("four quarter-height cards share one slot without blocking its neighbor",()=>{
  const entries=[
    {index:0,tile:{placement:{row:1,column:2}}},
    ...[1,2,3,4].map(index=>({index,tile:{appearance:{rows:.25}}})),
    {index:5,tile:{appearance:{rows:.75}}},
    {index:6,tile:{appearance:{rows:.5},placement:{row:2.25,column:1}}}
  ];
  const planned=planCardGrid(entries,2);
  for(const [offset,index] of [1,2,3,4].entries())
    assert.deepEqual(planned.get(index),{row:1+offset/4,column:1,width:1,height:.25});
  assert.deepEqual(planned.get(5),{row:2,column:2,width:1,height:.75});
  assert.deepEqual(planned.get(6),{row:2.25,column:1,width:1,height:.5});
  assert.equal(canPlaceCard(entries,2,1,{row:2.75,column:1},planned),true);
  assert.equal(canPlaceCard(entries,2,1,{row:2.6,column:1},planned),false);
  assert.equal(canPlaceCard(entries,2,1,{row:2.5,column:1},planned),false);
});
