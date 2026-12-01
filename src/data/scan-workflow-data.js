// 旧项目运行快照：保留节点与全部 Agent 二级记录，仅读取展示。
export const historicalWorkflow = {
  "originalTaskId": "src_20260914_174801_197734",
  "nodes": [
    {
      "id": "profile",
      "status": "done",
      "summary": {
        "file_count": 232,
        "high_risk_count": 160,
        "underexplored_count": 2
      },
      "message": ""
    },
    {
      "id": "environment",
      "status": "done",
      "summary": {
        "environment_ready": true,
        "summary": null
      },
      "message": ""
    },
    {
      "id": "discovery",
      "status": "done",
      "summary": {
        "candidates": 16
      },
      "message": ""
    },
    {
      "id": "ranking",
      "status": "done",
      "summary": {
        "queued": 0
      },
      "message": ""
    },
    {
      "id": "validation",
      "status": "done",
      "summary": {
        "findings": 0
      },
      "message": ""
    },
    {
      "id": "remediation",
      "status": "done",
      "summary": {
        "total": 0,
        "patched": 0,
        "failed": 0
      },
      "message": ""
    },
    {
      "id": "report",
      "status": "done",
      "summary": {
        "present": true
      },
      "message": ""
    }
  ],
  "activity": {
    "source": "agent_pool",
    "groups": {
      "discovery": {
        "label": "发现漏洞",
        "running": 0,
        "completed": 8,
        "failed": 0,
        "stale": 0
      },
      "validation": {
        "label": "验证漏洞",
        "running": 0,
        "completed": 13,
        "failed": 0,
        "stale": 0
      },
      "environment": {
        "label": "环境",
        "running": 0,
        "completed": 0,
        "failed": 0,
        "stale": 0
      },
      "profile": {
        "label": "画像/情报",
        "running": 0,
        "completed": 0,
        "failed": 0,
        "stale": 0
      },
      "ranking": {
        "label": "排序",
        "running": 0,
        "completed": 0,
        "failed": 0,
        "stale": 0
      },
      "remediation": {
        "label": "修复",
        "running": 0,
        "completed": 0,
        "failed": 0,
        "stale": 0
      },
      "other": {
        "label": "其他",
        "running": 0,
        "completed": 0,
        "failed": 0,
        "stale": 0
      }
    },
    "agents": [
      {
        "label": "漏洞验证-batch-016",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:50:05",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-015"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-015",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:50:03",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-016"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-014",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:50:02",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-014"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-013",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:50:01",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-013"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-012",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:59",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-012"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-011",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:58",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-011"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-010",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:57",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-010"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-009",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:56",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-008"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-008",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 8,
        "started_at": "2026-09-14T17:49:51",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-007"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-007",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 8,
        "started_at": "2026-09-14T17:49:50",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-006"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-006",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 7,
        "started_at": "2026-09-14T17:49:50",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-005"
          ],
          "serial": false
        }
      },
      {
        "label": "漏洞验证-batch-005",
        "kind": "validation",
        "kind_label": "验证漏洞",
        "status": "completed",
        "elapsed_seconds": 6,
        "started_at": "2026-09-14T17:49:50",
        "function": "source_validation_batch",
        "priority": "漏洞确认/安全确认",
        "metadata": {
          "candidate_ids": [
            "VULN-009"
          ],
          "serial": false
        }
      },
      {
        "label": "通用候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:34",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-08-general-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "general"
        }
      },
      {
        "label": "低关注面候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 4,
        "started_at": "2026-09-14T17:49:33",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-07-underexplored-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/models/implementations/mock_model.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py"
          ],
          "specialty": "underexplored"
        }
      },
      {
        "label": "并发资源候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 4,
        "started_at": "2026-09-14T17:49:30",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-06-resource-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "resource"
        }
      },
      {
        "label": "配置密钥候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 4,
        "started_at": "2026-09-14T17:49:29",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-05-config-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "configuration"
        }
      },
      {
        "label": "动态输入候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 4,
        "started_at": "2026-09-14T17:49:26",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-04-injection-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "injection"
        }
      },
      {
        "label": "解析器序列化候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 4,
        "started_at": "2026-09-14T17:49:25",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-03-parser-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "parser"
        }
      },
      {
        "label": "权限认证候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 6,
        "started_at": "2026-09-14T17:49:20",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-02-authz-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "authorization"
        }
      },
      {
        "label": "内存安全候选发现智能体",
        "kind": "discovery",
        "kind_label": "发现漏洞",
        "status": "completed",
        "elapsed_seconds": 5,
        "started_at": "2026-09-14T17:49:20",
        "function": "source_slice_discovery",
        "priority": "候选发现智能体",
        "metadata": {
          "task_id": "discover-01-memory-shard-01",
          "files": [
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/external_power_tools.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/ArtPrompt/base_prompt.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/HADES/attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/adaptive_attack.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/autonomous_orchestrator.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/ai_agents/exploitation_agent.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/evosynth/data_structures/ai_tool_system.py",
            "OpenRT-main/OpenRT/attacks/blackbox/implementations/himrd/attack.py"
          ],
          "specialty": "memory_safety"
        }
      }
    ],
    "running_total": 0,
    "completed_total": 21,
    "failed_total": 0,
    "stale_total": 0,
    "capacity": 4,
    "min_workers": 2,
    "updated_at": "2026-09-14T17:50:10"
  },
  "runStatus": {
    "task_id": "src_20260914_174801_197734",
    "status": "succeeded",
    "stage": "report",
    "message": "流水线完成",
    "error": "",
    "phase": "agent-detect",
    "pid": 26156,
    "updated_at": "2026-09-14T17:50:13",
    "output_dir": "C:\\Users\\huangchenghao\\Downloads\\InternShannon-Vulnerability-Detect-dev-pub\\InternShannon-Vulnerability-Detect-dev-pub\\output\\src_20260914_174801_197734",
    "target": "C:\\Users\\huangchenghao\\Downloads\\InternShannon-Vulnerability-Detect-dev-pub\\InternShannon-Vulnerability-Detect-dev-pub\\uploads\\20260914_174732_2c360f\\src"
  }
};
