const ROLES = Object.freeze({
  CITIZEN: 'Citizen',
  ADMIN: 'Administrator',
  MAINTENANCE: 'Maintenance Member'
});
const STATUSES = Object.freeze([
  'Submitted', 'Under Review', 'Assigned', 'In Progress',
  'Resolved', 'Rejected', 'Closed'
]);
const PRIORITIES = Object.freeze(['Low', 'Normal', 'High', 'Urgent']);
module.exports = { ROLES, STATUSES, PRIORITIES };
