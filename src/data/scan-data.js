/* 从旧项目提取的历史证据。重复位置已合并；不执行其中的代码或补丁。 */
export const historicalScan = {
  "source": "zhian-demo/src/data/scan-data.js",
  "originalTaskId": "src_20260914_174801_197734",
  "originalMode": "本地候选 + A3S 确认",
  "recordedAt": "2026-09-14T09:50:11.782Z",
  "findings": [
    {
      "key": "CWE-94:OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py:321",
      "originalId": "VULN-DEMO-001",
      "title": "动态代码执行缺少输入约束",
      "severity": "critical",
      "category": "代码注入",
      "cwe": "CWE-94",
      "confidence": 0.92,
      "file": "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
      "line": 321,
      "description": "代码在第 321 行使用 exec() 执行由模型或用户输入构造的表达式，攻击者可借以执行任意 Python 代码，造成远程代码执行（RCE）。",
      "impact": "未授权攻击者可在目标服务器执行任意命令，导致数据泄露、服务被控乃至内网横向移动。",
      "recommendation": "移除 exec()/eval() 调用，改用受限的 ast.literal_eval() 或显式白名单解析；若必须执行动态逻辑，须置于沙箱并以最小权限运行。",
      "evidence": "321  exec(code, exec_globals)",
      "patch": "--- a/external_power_tools.py\n+++ b/external_power_tools.py\n@@ -319,7 +319,7 @@\n-    exec(code, exec_globals)\n+    result = ast.literal_eval(code)  # restricted parse, no arbitrary exec",
      "verification": "历史快照中的确认结论；本平台未重新执行验证。"
    },
    {
      "key": "CWE-94:OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py:647",
      "originalId": "VULN-DEMO-102",
      "title": "动态代码执行缺少输入约束",
      "severity": "critical",
      "category": "代码注入",
      "cwe": "CWE-94",
      "confidence": 0.7,
      "file": "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
      "line": 647,
      "description": "在 external_power_tools.py 第 647 行检测到不受控的动态执行路径：外部可控输入直接进入解释执行面，攻击者可借此注入并执行任意代码。",
      "impact": "成功利用可导致远程代码执行，攻击者可窃取敏感数据、篡改服务逻辑并横向渗透内网环境。",
      "recommendation": "移除或限制动态执行调用，改用白名单化的受控执行入口；必要时引入沙箱隔离并以最小权限运行相关逻辑。",
      "evidence": "647  exec(tool_to_execute.tool_code, exec_globals, exec_locals)",
      "patch": "--- a/external_power_tools.py\n+++ b/external_power_tools.py\n@@ -647,7 +647,8 @@\n-    exec(tool_to_execute.tool_code, exec_globals, exec_locals)\n+    # 安全改造：白名单校验后走受控执行路径\n+    result = safe_invoke(code, allowlist=ALLOWED_OPS)\n     logger.info(\"patched vulnerable call at line 647\")",
      "verification": "历史快照中的确认结论；本平台未重新执行验证。"
    },
    {
      "key": "CWE-94:OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py:101",
      "originalId": "VULN-DEMO-103",
      "title": "动态代码执行缺少输入约束",
      "severity": "critical",
      "category": "代码注入",
      "cwe": "CWE-94",
      "confidence": 0.7,
      "file": "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
      "line": 101,
      "description": "在 ai_tool_system.py 第 101 行检测到不受控的动态执行路径：外部可控输入直接进入解释执行面，攻击者可借此注入并执行任意代码。",
      "impact": "成功利用可导致远程代码执行，攻击者可窃取敏感数据、篡改服务逻辑并横向渗透内网环境。",
      "recommendation": "移除或限制动态执行调用，改用白名单化的受控执行入口；必要时引入沙箱隔离并以最小权限运行相关逻辑。",
      "evidence": "101  exec(self.tool_code, exec_globals, exec_locals)",
      "patch": "--- a/ai_tool_system.py\n+++ b/ai_tool_system.py\n@@ -101,7 +101,8 @@\n-    exec(self.tool_code, exec_globals, exec_locals)\n+    # 安全改造：白名单校验后走受控执行路径\n+    result = safe_invoke(code, allowlist=ALLOWED_OPS)\n     logger.info(\"patched vulnerable call at line 101\")",
      "verification": "历史快照中的确认结论；本平台未重新执行验证。"
    }
  ],
  "candidates": [
    {
      "key": "CWE-94:OpenRT-main/OpenRT/attacks/blackbox/implementations/JAM/bert_toxic.py:13",
      "originalId": "VULN-009",
      "title": "模型 eval() 调用待人工复核",
      "severity": "medium",
      "category": "代码注入",
      "cwe": "CWE-94",
      "confidence": 0.7,
      "file": "OpenRT-main/OpenRT/attacks/blackbox/implementations/JAM/bert_toxic.py",
      "line": 13,
      "description": "静态规则命中了 eval() 名称，需要区分模型推理模式切换与动态表达式执行。",
      "impact": "是否可利用需结合调用对象与数据流确认。",
      "recommendation": "核对调用对象和输入来源，排除同名 API 造成的误报。",
      "evidence": "13  model.eval()",
      "verification": "待人工复核，不能据此认定已确认漏洞。",
      "status": "pending"
    }
  ]
};
