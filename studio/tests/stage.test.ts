import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageForChanges } from '../src/approvals.ts';

test('korter, langer en ander formaat beginnen opnieuw bij de planner, want het script volgt het plan', () => {
  assert.equal(stageForChanges('maak het korter'), 'content_planner');
  assert.equal(stageForChanges('iets langer graag'), 'content_planner');
  assert.equal(stageForChanges('ander formaat'), 'content_planner');
});

test('een ander onderwerp begint bij de trendonderzoeker, een andere toon bij de strateeg', () => {
  assert.equal(stageForChanges('ander onderwerp'), 'trend_researcher');
  assert.equal(stageForChanges('rustiger'), 'marketing_strategist');
});

test('de vroegste fase wint als er meerdere wensen zijn', () => {
  assert.equal(stageForChanges('korter en rustiger'), 'marketing_strategist');
  assert.equal(stageForChanges('korter en een ander onderwerp'), 'trend_researcher');
});

test('zonder herkenbare wens wordt alleen het script opnieuw geschreven', () => {
  assert.equal(stageForChanges('de tweede regel klopt niet'), 'scriptwriter');
});

test('een expliciet gekozen fase wordt gerespecteerd, behalve bij een ander onderwerp', () => {
  assert.equal(stageForChanges('korter', 'caption_writer'), 'caption_writer');
  assert.equal(stageForChanges('ander onderwerp', 'caption_writer'), 'trend_researcher');
});
