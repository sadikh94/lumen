import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseMainSubtitle, chooseSecondSubtitle, indexCues, subtitleAt } from '../src/util/Player/subtitles';

test('subtitle preferences never duplicate a track or disable the single-track default', () => {
  const tracks = ['en', 'uk'].map(languageCode => ({
    name: languageCode, languageCode, url: languageCode + '.vtt', isDefault: languageCode === 'en',
  }));
  assert.equal(chooseMainSubtitle(tracks, false, 'uk', false), tracks[0]);
  assert.equal(chooseMainSubtitle(tracks, true, 'uk', false), tracks[1]);
  assert.equal(chooseMainSubtitle(tracks, true, 'uk', true), undefined);
  assert.equal(chooseSecondSubtitle(tracks, true, 'en', tracks[0]), undefined);
  assert.equal(chooseSecondSubtitle(tracks, true, 'uk', tracks[0]), tracks[1]);
  assert.equal(chooseSecondSubtitle(tracks, false, 'uk'), undefined);
});

test('overlapping subtitle cues survive backward seeks and expire at the end boundary', () => {
  const cues = indexCues([
    { start: 2, end: 3, text: 'B' },
    { start: 1, end: 5, text: '<i>A</i> &amp; C' },
  ]);
  assert.equal(subtitleAt(cues, 5), '');
  assert.equal(subtitleAt(cues, 3), 'A & C');
  assert.equal(subtitleAt(cues, 2), 'A & C\nB');
  assert.equal(subtitleAt(cues, 0), '');
});
