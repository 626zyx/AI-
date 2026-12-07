// Saved prototype example. This endpoint and its connected state are simulated.
export const qwen3GuardModel = {
  id:'mdl-qwen3guard', name:'Qwen3Guard', vendor:'Alibaba',
  apiModel:'qwen3guard', baseUrl:'https://qwen3guard.example.com/v1',
  roles:['防护审核'], reasoning:false, status:'connected', sourceKind:'manual', source:'模型接入配置',
  inputModalities:['text'],
  note:'已接入的审核模型示例；本地模拟，不调用真实服务',
};

export const qwen3GuardStrategy = {
  id:'grd-qwen3guard', name:'qwen3guard防护策略', model:qwen3GuardModel.name, modelId:qwen3GuardModel.id,
  builtin:false, source:'custom', status:'published', provider:'Alibaba', stages:['输入','输出'], dims:[],
  auditModalities:['text'],
  mapping:{field:'decision',allow:'safe',block:'unsafe'},
  desc:'通过 API 进行输入与输出审核', verdict:'放行：safe；拦截：unsafe；其他输出记为审核异常',
  languages:'需使用实际业务语言样例验证',
  integration:'输入审核只传入原始请求；输出审核只传入靶标回复；将审核判定映射为 allow / block / error。',
  trial:{state:'passed',mode:'local-demo',actualModelInvoked:false,preset:true},
  updatedAt:'2026-11-27 16:00:00',
  runtime:{mode:'demo',actualConnected:false,unknownAction:'error',inputBlockedAction:'skip_target',
    outputBlockedAction:'suppress_response',modelId:qwen3GuardModel.id,stages:['输入','输出'],
    reviewContent:{input:'original_request',output:'target_response'}},
};
