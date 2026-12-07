import { load } from "./load.mjs";

const { RequestFailed } = await load("core/request/errors.mjs");

export function createFakeTransport({ ownerKind = "Organization", types = ["Epic", "Task"], labels = ["type:epic", "area:core"], fields = [], pageSize = 2, extraIssues = [], project = null, milestones = [] } = {}) {
  const log = [];
  const calls = [];
  const issues = [];
  const members = new Map();
  const labelRows = labels.map((name, index) => ({ id: `L_${name}`, name, description: `d${index}`, color: "ffffff" }));
  const page = (rows, after) => {
    const start = after === null || after === undefined ? 0 : Number(after);
    return { pageInfo: { hasNextPage: start + pageSize < rows.length, endCursor: String(start + pageSize) }, nodes: rows.slice(start, start + pageSize) };
  };
  const node = (issue) => ({
    id: issue.id, number: issue.number, url: issue.url, title: issue.title, state: "OPEN", body: issue.body, updatedAt: "2026-01-01T00:00:00Z", authorAssociation: "OWNER",
    author: { login: issue.author }, issueType: issue.typeName === null ? null : { name: issue.typeName }, parent: issue.parentId === null ? null : { number: issues.find((entry) => entry.id === issue.parentId).number },
    labels: { nodes: issue.labelNames.map((name) => ({ name })) }, blockedBy: { nodes: issue.blockedBy.map((id) => ({ number: issues.find((entry) => entry.id === id).number, state: "OPEN" })) },
    assignees: { nodes: (issue.assignees ?? []).map((login) => ({ login })) },
    issueFieldValues: { nodes: issue.fieldValues.map((value) => ({ __typename: "IssueFieldTextValue", tv: value.textValue, field: { name: fields.find((field) => field.id === value.fieldId).name } })) },
  });
  const valueNode = (field, value) => {
    if (value.iterationId !== undefined) return { __typename: "ProjectV2ItemFieldIterationValue", title: field.configuration.iterations.find((entry) => entry.id === value.iterationId).title };
    if (value.singleSelectOptionId !== undefined) return { __typename: "ProjectV2ItemFieldSingleSelectValue", name: field.options.find((option) => option.id === value.singleSelectOptionId).name };
    if (value.number !== undefined) return { __typename: "ProjectV2ItemFieldNumberValue", number: value.number };
    if (value.date !== undefined) return { __typename: "ProjectV2ItemFieldDateValue", date: value.date };
    return { __typename: "ProjectV2ItemFieldTextValue", text: value.text };
  };
  const handlers = {
    WorkItemsPreflightRepo: ({ after }) => ({ viewer: { login: "me" }, repository: { id: "R1", owner: { __typename: ownerKind, login: "o" }, labels: page(labelRows, after) } }),
    WorkItemsPreflightOrg: () => ({ owner: { issueTypes: { nodes: types.map((name) => ({ id: `T_${name}`, name, isEnabled: true })) }, issueFields: { nodes: fields } } }),
    WorkItemsPreflightUser: () => ({ owner: { issueTypes: null, issueFields: null } }),
    CreateIssue: ({ input }) => {
      const number = issues.length + 1;
      const issue = {
        number, id: `I_${number}`, url: `https://github.com/o/r/issues/${number}`, title: input.title, body: input.body, author: "me",
        typeName: types.find((name) => `T_${name}` === input.issueTypeId) ?? null, parentId: input.parentIssueId ?? null,
        labelNames: (input.labelIds ?? []).map((id) => id.slice(2)), blockedBy: [], fieldValues: input.issueFields ?? [],
      };
      issues.push(issue);
      if (project !== null && (input.projectV2Ids ?? []).includes(project.id)) members.set(issue.id, { id: `PVTI_${members.size + 1}`, values: [] });
      return { createIssue: { issue: { id: issue.id, number, url: issue.url } } };
    },
    AddBlockedBy: ({ input }) => {
      const issue = issues.find((entry) => entry.id === input.issueId);
      if (issue.blockedBy.includes(input.blockingIssueId)) throw new RequestFailed("Issue dependency already exists", { status: 200 });
      issue.blockedBy.push(input.blockingIssueId);
      return { addBlockedBy: { issue: { id: issue.id } } };
    },
    WorkItemsReadback: ({ number }) => ({ repository: { issue: issues.some((entry) => entry.number === number) ? node(issues.find((entry) => entry.number === number)) : null } }),
    WorkItemsMarked: ({ after }) => ({ search: page([...issues.map((issue) => ({ ...node(issue) })), ...extraIssues], after) }),
    WorkItemsIssues: ({ after }) => ({ repository: { issues: page([...issues.map(node), ...extraIssues], after) } }),
    WorkItemsBlockers: ({ number }) => ({ repository: { issue: issues.some((entry) => entry.number === number) ? node(issues.find((entry) => entry.number === number)) : null } }),
    ProjectFields: ({ org }) => ({ [org ? "organization" : "user"]: { projectV2: project === null ? null : { id: project.id, fields: { nodes: project.fields } } } }),
    ProjectItem: ({ number }) => {
      const issue = issues.find((entry) => entry.number === number);
      const member = members.get(issue?.id);
      return { repository: { issue: issue === undefined ? null : { projectItems: { nodes: member === undefined ? [] : [{ id: member.id, project: { id: project.id }, fieldValues: { nodes: member.values } }] } } } };
    },
    AddProjectItem: ({ input }) => {
      if (!members.has(input.contentId)) members.set(input.contentId, { id: `PVTI_${members.size + 1}`, values: [] });
      return { addProjectV2ItemById: { item: { id: members.get(input.contentId).id } } };
    },
    SetProjectField: ({ input }) => {
      const member = [...members.values()].find((entry) => entry.id === input.itemId);
      const field = project.fields.find((entry) => entry.id === input.fieldId);
      member.values = [...member.values.filter((entry) => entry.field.name !== field.name), { ...valueNode(field, input.value), field: { name: field.name } }];
      return { updateProjectV2ItemFieldValue: { projectV2Item: { id: member.id } } };
    },
  };
  return {
    log, calls, issues,
    graphql: async (query, variables = {}) => {
      const name = /(?:query|mutation)\s+(\w+)/.exec(query)[1];
      log.push(name);
      calls.push({ name, variables });
      return { status: 200, body: { data: handlers[name](variables) } };
    },
    rest: async (method, path, options = {}) => {
      calls.push({ name: `${method} ${path}`, options });
      if (method === "GET" && path.startsWith("repos/o/r/labels")) return { status: 200, body: labelRows.map(({ name, color, description }) => ({ name, color, description })) };
      if (method === "GET" && path.startsWith("repos/o/r/milestones")) {
        const at = Number(new URL(path, "https://example.test/").searchParams.get("page") ?? 1);
        return { status: 200, body: milestones.slice((at - 1) * 100, at * 100) };
      }
      if (method === "GET" && path.startsWith("repos/o/r/issues?")) {
        const params = new URL(path, "https://example.test/").searchParams;
        const at = Number(params.get("page") ?? 1);
        const rows = [...issues, ...extraIssues].filter((issue) => (issue.author?.login ?? issue.author) === params.get("creator")).map((issue) => ({ node_id: issue.id, number: issue.number, html_url: issue.url, body: issue.body, user: { login: issue.author?.login ?? issue.author }, ...(issue.pull_request === undefined ? {} : { pull_request: issue.pull_request }) }));
        return { status: 200, body: rows.slice((at - 1) * 100, at * 100) };
      }
      return { status: 201, body: { node_id: "M1" } };
    },
  };
}
