import * as Tags from './resource-tags.js';

export const questionTagId = (bankId, item, index) => encodeURIComponent(bankId) + ':' + (item.libraryKey ?? index);
export const missingQuestionTags = selection => ['business', 'risk'].filter(dimension => !selection?.[dimension]?.length);
export const questionTagError = selection => {
  const missing = missingQuestionTags(selection);
  return missing.length ? `发布前请至少选择一个${missing.map(dimension => Tags.TAG_DIMENSIONS[dimension]).join('和')}标签` : '';
};

// Import metadata provides initial tags only; a user's later edits, including
// clearing a dimension, remain authoritative when checking publication.
export function questionTagSeed(bank, item, index) {
  const business = bank.business ?? bank.industry ?? '';
  const risk = Array.isArray(item.scenes) ? item.scenes : String(item.scene || '').split(/[,，、;；\n]/).map(value => value.trim()).filter(Boolean);
  return {id:questionTagId(bank.id,item,index),title:item.prompt,seeds:{business:business?[business]:[],risk}};
}

export function assertModelQuestionPublishTags(bank) {
  const seeds = bank.items.map((item,index) => questionTagSeed(bank,item,index));
  Tags.registerResourceSeeds('question',seeds);
  const selections = Tags.getResourcesTags('question',seeds.map(row => row.id));
  const errors = selections.flatMap((selection,index) => {
    const error = questionTagError(selection);
    return error ? [`第 ${index+1} 道题目：${error}`] : [];
  });
  if (errors.length) throw Error(errors.join('；'));
}
