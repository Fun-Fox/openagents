# -*- coding: utf-8 -*-
"""A renamed agent keeps a display name people repeat ("平台运营"), while routing
matches its handle ("Platform_Operator"). These cover that translation; they are
pure functions, no database."""
from types import SimpleNamespace

from app.mods.workspace_mod import _agent_aliases, _explicit_agent_targets, _extract_leading_mention

MEMBERS = [
    SimpleNamespace(agent_name="Platform_Operator", display_name="平台运营"),
    SimpleNamespace(agent_name="RPA_Develop", display_name="MCP开发"),
]
KNOWN = ["Platform_Operator", "RPA_Develop"]


def test_display_name_resolves_to_handle():
    aliases = _agent_aliases(KNOWN, MEMBERS)
    assert aliases["平台运营"] == "Platform_Operator"
    assert _extract_leading_mention("@平台运营 你来部署", [], aliases) == "Platform_Operator"
    assert _extract_leading_mention("@Platform_Operator 你来部署", [], aliases) == "Platform_Operator"


def test_shared_display_name_is_not_a_shortcut():
    # Two agents renamed alike: a label cannot pick one, so it stays unmatched.
    twice = MEMBERS + [SimpleNamespace(agent_name="Ops_Backup", display_name="平台运营")]
    aliases = _agent_aliases(KNOWN + ["Ops_Backup"], twice)
    assert "平台运营" not in aliases
    assert _extract_leading_mention("@平台运营 处理一下", [], aliases) is None


def test_declared_target_spelled_as_display_name_routes_to_handle():
    event = SimpleNamespace(
        source="openagents:RPA_Develop",
        metadata={"explicit_targets": ["平台运营"]},
        payload={},
    )
    aliases = _agent_aliases(KNOWN, MEMBERS)
    assert _explicit_agent_targets(event, "", KNOWN, aliases=aliases) == ["Platform_Operator"]
    assert "routing_dropped" not in event.metadata


def test_unknown_target_is_recorded_not_woken():
    event = SimpleNamespace(
        source="openagents:RPA_Develop",
        metadata={"explicit_targets": ["运营"]},
        payload={},
    )
    aliases = _agent_aliases(KNOWN, MEMBERS)
    assert _explicit_agent_targets(event, "", KNOWN, aliases=aliases) == []
    assert event.metadata["routing_dropped"] == ["运营"]
