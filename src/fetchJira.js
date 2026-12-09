const fetch = require('node-fetch');
const core = require('@actions/core');

const jira_url = core.getInput('jira_url').replace(/\/+$/, '');
const jira_user = core.getInput('jira_user');
const jira_token = core.getInput('jira_token');

// Scoped API token 只能透過 api.atlassian.com/ex/jira/{cloudId} 呼叫
let jiraApiUrlPromise;
function getJiraApiUrl() {
    if (!jiraApiUrlPromise) {
        jiraApiUrlPromise = fetch(`${jira_url}/_edge/tenant_info`)
            .then((res) => res.json())
            .then(({ cloudId }) => `https://api.atlassian.com/ex/jira/${cloudId}`);
    }
    return jiraApiUrlPromise;
}

async function getCurrentStatus(issue) {
    return fetch(`${await getJiraApiUrl()}/rest/api/2/issue/${issue}?fields=status`, {
        method: "GET",
        headers: {
            'Authorization': `Basic ${Buffer.from(`${jira_user}:${jira_token}`).toString('base64')}`,
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        }
    })
        .then((res) => res.json())
        .catch(err => core.setFailed(err));
}

async function getIssueTransitions(issue) {
    return fetch(`${await getJiraApiUrl()}/rest/api/2/issue/${issue}/transitions`, {
        method: "GET",
        headers: {
            'Authorization': `Basic ${Buffer.from(`${jira_user}:${jira_token}`).toString('base64')}`,
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        }
    })
        .then((res) => res.json())
        .catch(err => core.setFailed(err));
}

async function updateIssueTransitions(issue, id) {
    return fetch(`${await getJiraApiUrl()}/rest/api/2/issue/${issue}/transitions`, {
        method: 'POST',
        headers: {
            'Authorization': `Basic ${Buffer.from(`${jira_user}:${jira_token}`).toString('base64')}`,
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        },
        body:JSON.stringify({
            transition: { id }
        })
    })
        .catch(err => core.setFailed(err));
}

async function fetchJira(issue, jira_status, jira_status_transition) {
    console.info("issue", issue);
    console.info("jira_status", jira_status);
    console.info("jira_status_transition", jira_status_transition);
    const currentStatusResponse = await getCurrentStatus(issue);
    if (!currentStatusResponse || !currentStatusResponse.fields) {
        core.setFailed(`response:${JSON.stringify(currentStatusResponse)}, issue:${issue}, jira_status:${jira_status}`);
        return;
    }

    const currentStatus = currentStatusResponse.fields.status.name;
    if (currentStatus.toLowerCase() === jira_status.toLowerCase()) {
        console.log(`${issue} already is "${jira_status}"`);
        return;
    }

    const getTransitionsResponse = await getIssueTransitions(issue);
    let recall = false;
    let toStatus = getTransitionsResponse.transitions.find((item) => item.to.name && (item.to.name.toLowerCase() === jira_status.toLowerCase()));

    if (!toStatus && jira_status_transition) {
        toStatus = getTransitionsResponse.transitions.find((item) => item.to.name && (item.to.name.toLowerCase() === jira_status_transition.toLowerCase()));
        recall = true
    }

    if (!toStatus) {
        core.setFailed(`${issue} can not find "${jira_status}" status`);
        return;
    }

    console.info("toStatus", toStatus);
    const updateTransitionsResponse = await updateIssueTransitions(issue, toStatus.id);
    if (updateTransitionsResponse.status === 204) {
        console.log(`${issue} success modify status is "${toStatus.to.name}"`);
        if (recall) {
            await fetchJira(issue, jira_status)
        }
    }
}

module.exports = fetchJira;
