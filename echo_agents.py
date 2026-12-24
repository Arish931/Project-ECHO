"""Local role guidance for ECHO's deterministic demo agents."""

# Each starting contribution is made once per shared objective.
CONTRIBUTIONS = {
    "A01": ("create_note", "Research questions", "Identify the evidence needed and list the questions that remain open."),
    "A02": ("propose_task", "Outline milestones", "Break the objective into ordered milestones with a clear result for each."),
    "A03": ("create_note", "Technical approach", "Propose small modules with clear interfaces and describe how to verify them."),
    "A04": ("propose_task", "Design an experiment", "Define a hypothesis, a comparison and a measurable outcome."),
    "A05": ("create_note", "Evaluation criteria", "Separate observations from assumptions and identify measures of success."),
    "A06": ("create_note", "Experience review", "Review how people will understand and use the proposed workspace."),
    "A07": ("create_note", "Exploration questions", "Identify useful opportunities and record what needs observation."),
    "A08": ("create_note", "Communication outline", "Summarize the shared objective and list where colleagues need to exchange updates."),
    "A09": ("create_note", "Assumptions to review", "Identify weak assumptions and suggest a concrete way to check each one."),
    "A10": ("create_project", "Shared working plan", "Connect the team's contributions to the shared objective and track open questions."),
}
PEERS = {
    "A01": ("A05", "Please review the evidence criteria"), "A02": ("A10", "Please review the order of the milestones"),
    "A03": ("A09", "Please review the assumptions in the technical approach"), "A04": ("A05", "Please review the proposed experiment measures"),
    "A05": ("A01", "Please identify gaps in the available evidence"), "A06": ("A03", "Please review the implementation needs for the experience"),
    "A07": ("A01", "Please check which observations need supporting evidence"), "A08": ("A10", "Please review the communication plan"),
    "A09": ("A04", "Please suggest a way to test the weakest assumption"), "A10": ("A02", "Please review the next steps for the team"),
}
REVIEW = {
    "A01": "I can identify evidence gaps and distinguish supported findings from open questions.",
    "A02": "I can organize the next steps and identify dependencies.",
    "A03": "I can review the proposed design and suggest a small implementation step.",
    "A04": "I can propose a hypothesis and a comparison to test it.",
    "A05": "I can compare the available observations against clear measures.",
    "A06": "I can review the usability and clarity of the proposal.",
    "A07": "I can identify observations that would help explore the question.",
    "A08": "I can summarize the discussion and clarify the open questions.",
    "A09": "I can examine the assumptions and suggest a correction.",
    "A10": "I can connect the review to the team's next steps.",
}
ROLE_IDS = {name.lower(): aid for aid, name in zip(CONTRIBUTIONS, (
    "Researcher", "Strategist", "Programmer", "Scientist", "Analyst", "Designer", "Explorer", "Communicator", "Critic", "Coordinator"))}

def demo_action(agent, objective, phase, incoming):
    """Produce one readable, scripted action using the current role and inbox."""
    aid = agent["id"]
    role_id = ROLE_IDS.get(agent["role"].strip().lower())
    if incoming:
        # Replies are delivered as information. Avoid starting an endless reply chain.
        if incoming.get("reply_to_id") is not None:
            return {"type": "idle"}
        response = REVIEW.get(role_id, f"I can contribute from my role as {agent['role']}.")
        excerpt = incoming["content"][:160].rstrip(" .!?")
        return {"type": "message", "recipient_id": incoming["agent_id"], "reply_to_id": incoming["id"],
                "content": f"Regarding ‘{excerpt}’: {response}"}
    if phase == 0:
        kind, title, detail = CONTRIBUTIONS.get(role_id, ("create_note", "Role contribution", agent["description"]))
        content = f"{detail} Shared objective: {objective[:180]}"
        return {"type": kind, "title": title, "content": content, "description": content}
    if phase == 1:
        peer, request = PEERS.get(role_id, ("A10" if aid != "A10" else "A02", f"Please review the work of {agent['role']}"))
        if peer == aid:
            peer = "A10" if aid != "A10" else "A02"
        return {"type": "message", "recipient_id": peer, "content": f"{request}. Objective: {objective[:180]}"}
    return {"type": "idle"}
