/**
 * Generates the Postman collection for the backend routes.
 * Run: node scripts/generate-postman-collection.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function request(name, method, urlPath, { body, test } = {}) {
  const requestDef = {
    method,
    header: [],
    url: {
      raw: `{{baseUrl}}${urlPath}`,
      host: ['{{baseUrl}}'],
      path: urlPath.replace(/^\//, '').split('/'),
    },
  };

  if (body !== undefined) {
    requestDef.header.push({ key: 'Content-Type', value: 'application/json' });
    requestDef.body = {
      mode: 'raw',
      raw: JSON.stringify(body, null, 2),
      options: { raw: { language: 'json' } },
    };
  }

  const item = { name, request: requestDef };
  if (test) {
    item.event = [
      {
        listen: 'test',
        script: { type: 'text/javascript', exec: test.trim().split('\n') },
      },
    ];
  }
  return item;
}

const setCsrf = `
if (pm.response.code < 300) {
  const json = pm.response.json();
  if (json.data && json.data.csrf_token) {
    pm.collectionVariables.set('csrfToken', json.data.csrf_token);
  }
}
`;

const authFolder = {
  name: 'Auth',
  item: [
    request('Health', 'GET', '/health?db=true', {
      test: `pm.test('status 200 and database connected', () => {
  pm.response.to.have.status(200);
  pm.expect(pm.response.json().data.database).to.eql('connected');
});`,
    }),
    request('Get CSRF Token', 'GET', '/auth/csrf', {
      test: `
${setCsrf}
pm.test('CSRF token issued', () => pm.response.to.have.status(200));
`,
    }),
    request('Login (Admin)', 'POST', '/auth/login', {
      body: { email: '{{adminEmail}}', password: '{{adminPassword}}' },
      test: `
${setCsrf}
pm.test('login succeeds and asks for MFA', () => {
  pm.response.to.have.status(200);
  const data = pm.response.json().data;
  pm.expect(data.mfa_required).to.eql(true);
});
`,
    }),
    // The admin session is MFA-pending after Login, so only MFA setup/enable work
    // until the factor is enabled. Me and Select Active Company come after it.
    request('MFA Setup', 'POST', '/auth/mfa/setup', {
      test: `
if (pm.response.code === 200) {
  const data = pm.response.json().data;
  pm.collectionVariables.set('mfaSecret', data.secret);
  console.log('MFA secret (add to your authenticator app):', data.secret);
  console.log('otpauth URI:', data.otpauth_uri);
}
pm.test('MFA setup processed', () => pm.expect([200, 409]).to.include(pm.response.code));
`,
    }),
    request('MFA Enable', 'POST', '/auth/mfa/enable', {
      body: { code: '{{mfaCode}}' },
      test: `
${setCsrf}
if (pm.response.code === 200) {
  pm.collectionVariables.set('mfaRecoveryCodes', JSON.stringify(pm.response.json().data.recovery_codes));
  console.log('Recovery codes (save once):', pm.response.json().data.recovery_codes);
}
pm.test('MFA enable processed', () => pm.expect([200, 409]).to.include(pm.response.code));
`,
    }),
    request('Current User (Me)', 'GET', '/auth/me', {
      test: `
pm.test('me returns memberships', () => pm.response.to.have.status(200));
const me = pm.response.json().data;
if (me.memberships && me.memberships.length > 0) {
  pm.collectionVariables.set('companyPublicId', me.memberships[0].company_public_id);
}
`,
    }),
    request('Select Active Company', 'POST', '/auth/company', {
      body: { company_public_id: '{{companyPublicId}}' },
      test: `
${setCsrf}
pm.test('active company selected', () => pm.response.to.have.status(200));
`,
    }),
    request('Logout', 'POST', '/auth/logout', {
      test: `
pm.test('logged out', () => pm.response.to.have.status(200));
pm.collectionVariables.set('csrfToken', '');
`,
    }),
    request('Get CSRF Token (after logout)', 'GET', '/auth/csrf', {
      test: `
${setCsrf}
pm.test('CSRF token issued', () => pm.response.to.have.status(200));
`,
    }),
    // Second sign-in: the factor exists now, so MFA Verify completes the sign-in
    // and the rest of the collection runs in this signed-in session.
    request('Login (Admin, next sign-in)', 'POST', '/auth/login', {
      body: { email: '{{adminEmail}}', password: '{{adminPassword}}' },
      test: `
${setCsrf}
pm.test('login succeeds and asks for MFA', () => {
  pm.response.to.have.status(200);
  const data = pm.response.json().data;
  pm.expect(data.mfa_required).to.eql(true);
});
`,
    }),
    request('MFA Verify', 'POST', '/auth/mfa/verify', {
      body: { code: '{{mfaCode}}' },
      test: `
${setCsrf}
pm.test('MFA verified', () => pm.response.to.have.status(200));
`,
    }),
  ],
};

const organisationFolder = {
  name: 'Organisation',
  item: [
    request('Get Current Company', 'GET', '/companies/current', {
      test: `pm.test('company returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update Current Company', 'PATCH', '/companies/current', {
      body: { currency: 'MWK', timezone: 'Africa/Blantyre' },
      test: `pm.test('company updated', () => pm.response.to.have.status(200));`,
    }),
    request('List Branches', 'GET', '/branches?page=1&pageSize=25', {
      test: `pm.test('branches listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Branch', 'POST', '/branches', {
      body: { name: 'Postman Branch {{$timestamp}}', code: 'PMB{{$timestamp}}', location: 'Test location' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('branchPublicId', pm.response.json().data.public_id);
}
pm.test('branch created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Get Branch', 'GET', '/branches/{{branchPublicId}}', {
      test: `pm.test('branch returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update Branch', 'PATCH', '/branches/{{branchPublicId}}', {
      body: { name: 'Postman Branch Updated' },
      test: `pm.test('branch updated', () => pm.response.to.have.status(200));`,
    }),
    request('Deactivate Branch', 'DELETE', '/branches/{{branchPublicId}}', {
      test: `pm.test('branch deactivated', () => pm.response.to.have.status(200));`,
    }),
    request('List Departments', 'GET', '/departments?page=1&pageSize=25', {
      test: `pm.test('departments listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Department', 'POST', '/departments', {
      body: { name: 'Postman Department {{$timestamp}}', code: 'PMD{{$timestamp}}' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('departmentPublicId', pm.response.json().data.public_id);
}
pm.test('department created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Update Department', 'PATCH', '/departments/{{departmentPublicId}}', {
      body: { name: 'Postman Department Updated' },
      test: `pm.test('department updated', () => pm.response.to.have.status(200));`,
    }),
    request('Deactivate Department', 'DELETE', '/departments/{{departmentPublicId}}', {
      test: `pm.test('department deactivated', () => pm.response.to.have.status(200));`,
    }),
    request('List Designations', 'GET', '/designations?page=1&pageSize=25', {
      test: `pm.test('designations listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Designation', 'POST', '/designations', {
      body: { name: 'Postman Designation {{$timestamp}}', code: 'PMG{{$timestamp}}' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('designationPublicId', pm.response.json().data.public_id);
}
pm.test('designation created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Update Designation', 'PATCH', '/designations/{{designationPublicId}}', {
      body: { name: 'Postman Designation Updated' },
      test: `pm.test('designation updated', () => pm.response.to.have.status(200));`,
    }),
    request('Deactivate Designation', 'DELETE', '/designations/{{designationPublicId}}', {
      test: `pm.test('designation deactivated', () => pm.response.to.have.status(200));`,
    }),
  ],
};

const usersFolder = {
  name: 'Users & Memberships',
  item: [
    request('List Users', 'GET', '/users?page=1&pageSize=25', {
      test: `pm.test('users listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create User', 'POST', '/users', {
      body: {
        email: '{{newUserEmail}}',
        password: '{{newUserPassword}}',
        first_name: 'Postman',
        last_name: 'User',
        role_public_ids: ['{{employeeRolePublicId}}'],
      },
      test: `
if (pm.response.code === 201) {
  const data = pm.response.json().data;
  pm.collectionVariables.set('userPublicId', data.public_id);
  pm.collectionVariables.set('membershipPublicId', data.membership.public_id);
}
pm.test('user created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Get User', 'GET', '/users/{{userPublicId}}', {
      test: `pm.test('user returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update User', 'PATCH', '/users/{{userPublicId}}', {
      body: { first_name: 'Postman Updated' },
      test: `pm.test('user updated', () => pm.response.to.have.status(200));`,
    }),
    request('Deactivate User', 'POST', '/users/{{userPublicId}}/deactivate', {
      test: `pm.test('user deactivated', () => pm.response.to.have.status(200));`,
    }),
    request('Activate User', 'POST', '/users/{{userPublicId}}/activate', {
      test: `pm.test('user activated', () => pm.response.to.have.status(200));`,
    }),
    request('List User Memberships', 'GET', '/users/{{userPublicId}}/memberships', {
      test: `pm.test('memberships listed', () => pm.response.to.have.status(200));`,
    }),
    request('Assign Membership Role', 'POST', '/memberships/{{membershipPublicId}}/roles', {
      body: { role_public_id: '{{rolePublicId}}' },
      test: `pm.test('role assigned', () => pm.expect([201, 404]).to.include(pm.response.code));`,
    }),
    request('List Membership Roles', 'GET', '/memberships/{{membershipPublicId}}/roles', {
      test: `pm.test('membership roles listed', () => pm.response.to.have.status(200));`,
    }),
    request('Remove Membership Role', 'DELETE', '/memberships/{{membershipPublicId}}/roles/{{rolePublicId}}', {
      test: `pm.test('role removed', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    // Password reset needs the user from Create User, so it runs after it.
    request('Forgot Password', 'POST', '/auth/forgot-password', {
      body: { email: '{{newUserEmail}}' },
      test: `\npm.test('generic success response', () => pm.response.to.have.status(200));\nconst info = pm.response.json().data;\nif (info.reset_token) pm.collectionVariables.set('resetToken', info.reset_token);\n`,
    }),
    request('Reset Password', 'POST', '/auth/reset-password', {
      body: { token: '{{resetToken}}', password: '{{newUserPassword}}' },
      test: `pm.test('password reset', () => pm.response.to.have.status(200));`,
    }),
  ],
};

const rolesFolder = {
  name: 'Roles & Permissions',
  item: [
    request('List Permissions', 'GET', '/permissions', {
      test: `pm.test('permissions listed', () => pm.response.to.have.status(200));`,
    }),
    request('List Roles', 'GET', '/roles', {
      test: `
pm.test('roles listed', () => pm.response.to.have.status(200));
const roles = pm.response.json().data;
const employee = roles.find((r) => r.code === 'EMPLOYEE');
if (employee) pm.collectionVariables.set('employeeRolePublicId', employee.public_id);
`,
    }),
    request('Create Role', 'POST', '/roles', {
      body: { name: 'Postman Auditor {{$timestamp}}', code: 'PMAU{{$timestamp}}', description: 'Test role' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('rolePublicId', pm.response.json().data.public_id);
}
pm.test('role created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Get Role', 'GET', '/roles/{{rolePublicId}}', {
      test: `pm.test('role returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update Role', 'PATCH', '/roles/{{rolePublicId}}', {
      body: { name: 'Postman Auditor Updated' },
      test: `pm.test('role updated', () => pm.response.to.have.status(200));`,
    }),
    request('Replace Role Permissions', 'PUT', '/roles/{{rolePublicId}}/permissions', {
      body: { permission_codes: ['audit.read', 'reports.workforce'] },
      test: `pm.test('permissions replaced', () => pm.response.to.have.status(200));`,
    }),
    request('Add Role Permission', 'POST', '/roles/{{rolePublicId}}/permissions', {
      body: { permission_code: 'organisation.read' },
      test: `pm.test('permission added', () => pm.response.to.have.status(201));`,
    }),
    request('Remove Role Permission', 'DELETE', '/roles/{{rolePublicId}}/permissions/organisation.read', {
      test: `pm.test('permission removed', () => pm.response.to.have.status(200));`,
    }),
  ],
};

const phase3Folder = {
  name: 'Phase 3 — Employees, Documents, Approvals, Reports',
  description:
    'Sign in as an HR_ADMIN user (create one in Users & Memberships with the HR_ADMIN role) before running this folder. Run the requests in order: earlier requests save public ids and organisation references into collection variables.',
  item: [
    request('List Employment Types', 'GET', '/employment-types', {
      test: `
pm.test('employment types listed', () => pm.response.to.have.status(200));
const types = pm.response.json().data;
const permanent = types.find((t) => t.code === 'PERMANENT') || types[0];
if (permanent) pm.collectionVariables.set('employmentTypePublicId', permanent.public_id);
`,
    }),
    request('List Branches (pick reference)', 'GET', '/branches', {
      test: `
pm.test('branches listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('branchPublicId', rows[0].public_id);
`,
    }),
    request('List Departments (pick reference)', 'GET', '/departments', {
      test: `
pm.test('departments listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('departmentPublicId', rows[0].public_id);
`,
    }),
    request('List Designations (pick reference)', 'GET', '/designations', {
      test: `
pm.test('designations listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('designationPublicId', rows[0].public_id);
`,
    }),
    request('Create Designation (if needed)', 'POST', '/designations', {
      body: { name: 'Postman HR Officer', code: 'PM_P3_HRO' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('designationPublicId', pm.response.json().data.public_id);
}
pm.test('designation created or exists', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('List Employees', 'GET', '/employees?page=1&pageSize=25', {
      test: `pm.test('employees listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Employee', 'POST', '/employees', {
      body: { first_name: 'Chikondi', last_name: 'Banda', date_of_birth: '1990-05-10', gender: 'male', nationality: 'Malawian' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('employeePublicId', pm.response.json().data.public_id);
}
pm.test('employee created', () => pm.response.to.have.status(201));
`,
    }),
    request('Get Employee Profile', 'GET', '/employees/{{employeePublicId}}', {
      test: `pm.test('profile returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update Employee', 'PATCH', '/employees/{{employeePublicId}}', {
      body: { middle_name: 'Peter' },
      test: `pm.test('employee updated', () => pm.response.to.have.status(200));`,
    }),
    request('Add Contact', 'POST', '/employees/{{employeePublicId}}/contacts', {
      body: { contact_type: 'phone', value: '+265991234567', is_primary: true },
      test: `pm.test('contact added', () => pm.response.to.have.status(201));`,
    }),
    request('Add Address', 'POST', '/employees/{{employeePublicId}}/addresses', {
      body: { address_type: 'residential', address_line1: 'Area 3', city: 'Lilongwe', country: 'Malawi' },
      test: `pm.test('address added', () => pm.response.to.have.status(201));`,
    }),
    request('Add Emergency Contact', 'POST', '/employees/{{employeePublicId}}/emergency-contacts', {
      body: { full_name: 'Mary Banda', relationship: 'Spouse', phone: '+265991111111' },
      test: `pm.test('emergency contact added', () => pm.response.to.have.status(201));`,
    }),
    request('Add Bank Account', 'POST', '/employees/{{employeePublicId}}/bank-accounts', {
      body: {
        bank_name: 'National Bank of Malawi',
        account_name: 'Chikondi Banda',
        account_number: '1002345{{$randomInt}}',
        is_primary: true,
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('bankAccountPublicId', pm.response.json().data.public_id);
}
pm.test('bank account added', () => pm.response.to.have.status(201));
`,
    }),
    request('List Bank Accounts', 'GET', '/employees/{{employeePublicId}}/bank-accounts', {
      test: `pm.test('bank accounts listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Employment Record', 'POST', '/employees/{{employeePublicId}}/employment-records', {
      body: {
        employment_type_public_id: '{{employmentTypePublicId}}',
        start_date: '2026-01-01',
        employment_status: 'active',
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('employmentRecordPublicId', pm.response.json().data.public_id);
}
pm.test('employment record created', () => pm.response.to.have.status(201));
`,
    }),
    request('List Employment Records', 'GET', '/employees/{{employeePublicId}}/employment-records', {
      test: `pm.test('employment records listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Assignment', 'POST', '/employees/{{employeePublicId}}/assignments', {
      body: {
        employment_record_public_id: '{{employmentRecordPublicId}}',
        branch_public_id: '{{branchPublicId}}',
        department_public_id: '{{departmentPublicId}}',
        designation_public_id: '{{designationPublicId}}',
        is_primary: true,
        effective_from: '2026-01-01',
        change_reason: 'Initial assignment',
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('assignmentPublicId', pm.response.json().data.public_id);
}
pm.test('assignment created', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('List Assignments', 'GET', '/employees/{{employeePublicId}}/assignments', {
      test: `pm.test('assignments listed', () => pm.response.to.have.status(200));`,
    }),
    request('List Document Categories', 'GET', '/document-categories', {
      test: `
pm.test('document categories listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('categoryPublicId', rows[0].public_id);
`,
    }),
    request('Upload Document', 'POST', '/documents', {
      body: {
        filename: 'postman-contract.pdf',
        mime_type: 'application/pdf',
        content_base64: 'JVBERi0xLjQgcG9zdG1hbiB0ZXN0',
        category_public_id: '{{categoryPublicId}}',
        access_classification: 'internal',
        employee_public_id: '{{employeePublicId}}',
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('documentPublicId', pm.response.json().data.document.public_id);
}
pm.test('document uploaded', () => pm.response.to.have.status(201));
`,
    }),
    request('Get Document', 'GET', '/documents/{{documentPublicId}}', {
      test: `pm.test('document returned', () => pm.response.to.have.status(200));`,
    }),
    request('Download Document', 'GET', '/documents/{{documentPublicId}}/download', {
      test: `pm.test('document downloaded', () => pm.response.to.have.status(200));`,
    }),
    request('List Employee Documents', 'GET', '/employees/{{employeePublicId}}/documents', {
      test: `pm.test('employee documents listed', () => pm.response.to.have.status(200));`,
    }),
    request('Update Document Classification', 'PATCH', '/documents/{{documentPublicId}}', {
      body: { access_classification: 'confidential' },
      test: `pm.test('document updated', () => pm.response.to.have.status(200));`,
    }),
    request('List Approval Workflows', 'GET', '/approval-workflows', {
      test: `
pm.test('workflows listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
const wf = rows.find((w) => w.code === 'PROFILE_CORRECTION') || rows[0];
if (wf) pm.collectionVariables.set('workflowPublicId', wf.public_id);
`,
    }),
    request('Submit Profile Correction', 'POST', '/profile-corrections', {
      body: {
        employee_public_id: '{{employeePublicId}}',
        field_name: 'nationality',
        proposed_value: 'Malawian',
        reason: 'Postman test request',
      },
      test: `
if (pm.response.code === 201) {
  const data = pm.response.json().data;
  pm.collectionVariables.set('correctionPublicId', data.public_id);
  pm.collectionVariables.set('approvalInstancePublicId', data.approval_instance.public_id);
}
pm.test('profile correction submitted', () => pm.response.to.have.status(201));
`,
    }),
    request('List Profile Corrections', 'GET', '/profile-corrections', {
      test: `pm.test('profile corrections listed', () => pm.response.to.have.status(200));`,
    }),
    request('Get Profile Correction', 'GET', '/profile-corrections/{{correctionPublicId}}', {
      test: `pm.test('profile correction returned', () => pm.response.to.have.status(200));`,
    }),
    request('List Pending Approvals', 'GET', '/approvals/pending', {
      test: `pm.test('pending approvals listed', () => pm.response.to.have.status(200));`,
    }),
    request('List Approvals', 'GET', '/approvals', {
      test: `pm.test('approvals listed', () => pm.response.to.have.status(200));`,
    }),
    request('Get Approval', 'GET', '/approvals/{{approvalInstancePublicId}}', {
      test: `pm.test('approval returned', () => pm.response.to.have.status(200));`,
    }),
    request('Cancel Own Approval', 'POST', '/approvals/{{approvalInstancePublicId}}/actions', {
      body: { action: 'cancel', comments: 'Postman cleanup' },
      test: `pm.test('approval cancelled', () => pm.expect([200, 409]).to.include(pm.response.code));`,
    }),
    request('Resubmit Profile Correction', 'POST', '/profile-corrections/{{correctionPublicId}}/resubmit', {
      body: { proposed_value: 'Malawian', reason: 'Resubmitted from Postman' },
      test: `pm.test('resubmit processed', () => pm.expect([200, 400, 403]).to.include(pm.response.code));`,
    }),
    request('Get Workforce Report', 'GET', '/reports/workforce', {
      test: `pm.test('workforce report returned', () => pm.response.to.have.status(200));`,
    }),
    request('List Audit Logs for Employee', 'GET', '/audit-logs?entity_type=employee&entity_public_id={{employeePublicId}}', {
      test: `pm.test('audit logs listed', () => pm.response.to.have.status(200));`,
    }),
    request('List Audit Logs (all)', 'GET', '/audit-logs?page=1&pageSize=25', {
      test: `pm.test('audit logs listed', () => pm.response.to.have.status(200));`,
    }),
  ],
};

const phase4HrFolder = {
  name: 'Phase 4 — Leave, Announcements & Notifications (HR_ADMIN)',
  item: [
    request('List Leave Types', 'GET', '/leave/types', {
      test: `
pm.test('leave types listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
const annual = rows.find((t) => t.code === 'ANNUAL') || rows[0];
if (annual) pm.collectionVariables.set('annualLeaveTypePublicId', annual.public_id);
`,
    }),
    request('Create Leave Type', 'POST', '/leave/types', {
      body: { name: 'Postman Study Leave {{$timestamp}}', code: 'PMSTUDY{{$timestamp}}', is_paid: true },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('p4LeaveTypePublicId', pm.response.json().data.public_id);
}
pm.test('leave type create processed', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Update Leave Type', 'PATCH', '/leave/types/{{p4LeaveTypePublicId}}', {
      body: { name: 'Postman Study Leave (updated)' },
      test: `pm.test('leave type update processed', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('List Leave Policies', 'GET', '/leave/policies', {
      test: `
pm.test('leave policies listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
const pol = rows.find((p) => p.code.startsWith('PMPOL'));
if (pol) pm.collectionVariables.set('p4PolicyPublicId', pol.public_id);
`,
    }),
    request('Create Leave Policy', 'POST', '/leave/policies', {
      body: {
        name: 'Postman Policy {{$timestamp}}',
        code: 'PMPOL{{$timestamp}}',
        description: 'Created by the Postman collection',
        entitlements: [
          { leave_type_public_id: '{{annualLeaveTypePublicId}}', entitlement_days: 20 },
        ],
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('p4PolicyPublicId', pm.response.json().data.public_id);
}
pm.test('leave policy create processed', () => pm.expect([201, 409]).to.include(pm.response.code));
`,
    }),
    request('Apply Policy to Employee', 'POST', '/leave/allocations/apply-policy', {
      body: {
        employee_public_id: '{{employeePublicId}}',
        policy_public_id: '{{p4PolicyPublicId}}',
        cycle_start_date: '2030-01-01',
        cycle_end_date: '2035-12-31',
      },
      test: `
pm.test('policy applied', () => pm.response.to.have.status(200));
const result = pm.response.json().data;
if (result.created && result.created.length > 0) {
  pm.collectionVariables.set('p4AllocationPublicId', result.created[0].public_id);
}
`,
    }),
    request('List Leave Allocations', 'GET', '/leave/allocations?page=1&pageSize=25', {
      test: `
pm.test('leave allocations listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
const row = rows.find((r) => r.leave_type.code === 'ANNUAL') || rows[0];
if (row) pm.collectionVariables.set('p4AllocationPublicId', row.public_id);
`,
    }),
    request('Adjust Allocation', 'POST', '/leave/allocations/{{p4AllocationPublicId}}/adjustments', {
      body: { days: 1, reason: 'Postman adjustment' },
      test: `pm.test('adjustment processed', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('Allocation Ledger', 'GET', '/leave/allocations/{{p4AllocationPublicId}}/ledger', {
      test: `pm.test('ledger returned', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('List Leave Balances', 'GET', '/leave/balances?page=1&pageSize=25', {
      test: `pm.test('leave balances listed', () => pm.response.to.have.status(200));`,
    }),
    request('List Leave Applications', 'GET', '/leave/applications?page=1&pageSize=25', {
      test: `
pm.test('leave applications listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('p4LeaveApplicationPublicId', rows[0].public_id);
`,
    }),
    request('Create Public Holiday', 'POST', '/leave/holidays', {
      body: { name: 'Postman Holiday', holiday_date: '2033-12-25' },
      test: `pm.test('holiday create processed', () => pm.expect([201, 409]).to.include(pm.response.code));`,
    }),
    request('List Public Holidays', 'GET', '/leave/holidays', {
      test: `pm.test('holidays listed', () => pm.response.to.have.status(200));`,
    }),
    request('Create Blackout Period', 'POST', '/leave/blackout-periods', {
      body: { start_date: '2034-12-30', end_date: '2034-12-31', reason: 'Postman blackout' },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('p4BlackoutPublicId', pm.response.json().data.public_id);
}
pm.test('blackout created', () => pm.response.to.have.status(201));
`,
    }),
    request('List Blackout Periods', 'GET', '/leave/blackout-periods', {
      test: `pm.test('blackouts listed', () => pm.response.to.have.status(200));`,
    }),
    request('Deactivate Blackout Period', 'DELETE', '/leave/blackout-periods/{{p4BlackoutPublicId}}', {
      test: `pm.test('blackout deactivated', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('Get Leave Report', 'GET', '/reports/leave', {
      test: `pm.test('leave report returned', () => pm.response.to.have.status(200));`,
    }),
    request('Get Leave Balance Report', 'GET', '/reports/leave/balances', {
      test: `pm.test('leave balance report returned', () => pm.response.to.have.status(200));`,
    }),
    request('Create Announcement (Draft)', 'POST', '/announcements', {
      body: {
        title: 'Postman announcement',
        content: 'Created by the Postman collection.',
        summary: 'Postman test announcement',
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('p4AnnouncementPublicId', pm.response.json().data.public_id);
}
pm.test('announcement created', () => pm.response.to.have.status(201));
`,
    }),
    request('List Announcements', 'GET', '/announcements?page=1&pageSize=25', {
      test: `pm.test('announcements listed', () => pm.response.to.have.status(200));`,
    }),
    request('Publish Announcement', 'POST', '/announcements/{{p4AnnouncementPublicId}}/publish', {
      test: `pm.test('announcement publish processed', () => pm.expect([200, 409]).to.include(pm.response.code));`,
    }),
    request('Get Announcement', 'GET', '/announcements/{{p4AnnouncementPublicId}}', {
      test: `pm.test('announcement returned', () => pm.response.to.have.status(200));`,
    }),
    request('Update Announcement', 'PATCH', '/announcements/{{p4AnnouncementPublicId}}', {
      body: { title: 'Postman announcement (updated)' },
      test: `pm.test('announcement updated', () => pm.response.to.have.status(200));`,
    }),
    request('Archive Announcement', 'POST', '/announcements/{{p4AnnouncementPublicId}}/archive', {
      test: `pm.test('announcement archived', () => pm.response.to.have.status(200));`,
    }),
    request('List Notifications', 'GET', '/notifications?page=1&pageSize=25', {
      test: `
pm.test('notifications listed', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
if (rows.length > 0) pm.collectionVariables.set('p4NotificationPublicId', rows[0].public_id);
`,
    }),
    request('Unread Notification Count', 'GET', '/notifications/unread-count', {
      test: `pm.test('unread count returned', () => pm.response.to.have.status(200));`,
    }),
    request('Read Notification', 'POST', '/notifications/{{p4NotificationPublicId}}/read', {
      test: `pm.test('notification read processed', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('Dismiss Notification', 'POST', '/notifications/{{p4NotificationPublicId}}/dismiss', {
      test: `pm.test('notification dismiss processed', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('Read All Notifications', 'POST', '/notifications/read-all', {
      test: `pm.test('all notifications marked read', () => pm.response.to.have.status(200));`,
    }),
  ],
};

const phase4PortalFolder = {
  name: 'Phase 4 — Employee Portal (EMPLOYEE user linked to an employee)',
  description:
    'Signs in as the employee user (employeeEmail / employeePassword) at the start of the folder. That user must have the EMPLOYEE role and be linked to an employee record.',
  item: [
    request('Get CSRF Token (Employee)', 'GET', '/auth/csrf', {
      test: `
${setCsrf}
pm.test('CSRF token issued', () => pm.response.to.have.status(200));
`,
    }),
    request('Login (Employee)', 'POST', '/auth/login', {
      body: { email: '{{employeeEmail}}', password: '{{employeePassword}}' },
      test: `
${setCsrf}
pm.test('employee signed in', () => pm.response.to.have.status(200));
`,
    }),
    request('Get Portal Profile', 'GET', '/portal/profile', {
      test: `pm.test('portal profile returned', () => pm.response.to.have.status(200));`,
    }),
    request('Portal Leave Balances', 'GET', '/portal/leave/balances', {
      test: `pm.test('portal balances returned', () => pm.response.to.have.status(200));`,
    }),
    request('Portal Leave Applications', 'GET', '/portal/leave/applications', {
      test: `pm.test('portal leave applications returned', () => pm.response.to.have.status(200));`,
    }),
    request('Submit Portal Leave Application', 'POST', '/portal/leave/applications', {
      body: {
        leave_type_public_id: '{{annualLeaveTypePublicId}}',
        start_date: '2035-01-01',
        end_date: '2035-01-02',
        reason: 'Postman leave request',
      },
      test: `
if (pm.response.code === 201) {
  pm.collectionVariables.set('p4PortalApplicationPublicId', pm.response.json().data.public_id);
}
pm.test('portal leave request processed', () => pm.expect([201, 400, 409]).to.include(pm.response.code));
`,
    }),
    request('Get Portal Leave Application', 'GET', '/portal/leave/applications/{{p4PortalApplicationPublicId}}', {
      test: `pm.test('portal leave application returned', () => pm.expect([200, 404]).to.include(pm.response.code));`,
    }),
    request('Cancel Portal Leave Application', 'POST', '/portal/leave/applications/{{p4PortalApplicationPublicId}}/cancel', {
      body: { comments: 'Postman cleanup' },
      test: `pm.test('portal cancel processed', () => pm.expect([200, 403, 404, 409]).to.include(pm.response.code));`,
    }),
    request('Portal Announcements', 'GET', '/portal/announcements', {
      test: `pm.test('portal announcements returned', () => pm.response.to.have.status(200));`,
    }),
    request('Portal Documents', 'GET', '/portal/documents', {
      test: `pm.test('portal documents processed', () => pm.expect([200, 403]).to.include(pm.response.code));`,
    }),
  ],
};

const collection = {
  info: {
    name: 'KFC HRMS Backend — Phases 2, 3 & 4',
    description:
      'Auth (MFA, password reset), organisation, roles, users and memberships (Phase 2); employees, documents, approvals, profile corrections, reports and audit (Phase 3); leave, portal, announcements, notifications and leave reports (Phase 4). Postman stores cookies automatically. The collection pre-request script adds the x-csrf-token header from the csrfToken variable. Run the folders in order. The Auth folder needs a fresh admin user with no MFA yet: it signs in, runs MFA Setup, then MFA Enable with a code from the mfaSecret shown by MFA Setup (put the secret into an authenticator app and set the mfaCode variable, or use scripts/run-postman-collection.mjs, which fills in the code), selects the company, signs out, signs in again and runs MFA Verify. Forgot Password and Reset Password run at the end of Users & Memberships, after Create User. The Phase 4 portal folder starts with its own employee sign-in (employeeEmail / employeePassword) for an EMPLOYEE user linked to an employee record.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  event: [
    {
      listen: 'prerequest',
      script: {
        type: 'text/javascript',
        exec: [
          "const method = pm.request.method.toUpperCase();",
          "if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {",
          "  pm.request.headers.upsert({ key: 'x-csrf-token', value: pm.collectionVariables.get('csrfToken') || '' });",
          '}',
        ],
      },
    },
  ],
  variable: [
    { key: 'baseUrl', value: 'http://localhost:4000/api/v1' },
    { key: 'adminEmail', value: 'admin@kfc.mw' },
    { key: 'adminPassword', value: 'Admin@Kfc2026!' },
    { key: 'newUserEmail', value: 'postman.user@kfc.mw' },
    { key: 'newUserPassword', value: 'PostmanUser2026!' },
    { key: 'employeeEmail', value: 'postman.employee@kfc.mw' },
    { key: 'employeePassword', value: 'PostmanEmp2026!' },
    { key: 'csrfToken', value: '' },
    { key: 'companyPublicId', value: '' },
    { key: 'mfaSecret', value: '' },
    { key: 'mfaCode', value: '' },
    { key: 'mfaRecoveryCodes', value: '' },
    { key: 'resetToken', value: '' },
    { key: 'branchPublicId', value: '' },
    { key: 'departmentPublicId', value: '' },
    { key: 'designationPublicId', value: '' },
    { key: 'userPublicId', value: '' },
    { key: 'membershipPublicId', value: '' },
    { key: 'rolePublicId', value: '' },
    { key: 'employeeRolePublicId', value: '' },
    { key: 'employmentTypePublicId', value: '' },
    { key: 'employeePublicId', value: '' },
    { key: 'bankAccountPublicId', value: '' },
    { key: 'employmentRecordPublicId', value: '' },
    { key: 'assignmentPublicId', value: '' },
    { key: 'categoryPublicId', value: '' },
    { key: 'documentPublicId', value: '' },
    { key: 'workflowPublicId', value: '' },
    { key: 'correctionPublicId', value: '' },
    { key: 'approvalInstancePublicId', value: '' },
    { key: 'annualLeaveTypePublicId', value: '' },
    { key: 'p4LeaveTypePublicId', value: '' },
    { key: 'p4PolicyPublicId', value: '' },
    { key: 'p4AllocationPublicId', value: '' },
    { key: 'p4BlackoutPublicId', value: '' },
    { key: 'p4LeaveApplicationPublicId', value: '' },
    { key: 'p4AnnouncementPublicId', value: '' },
    { key: 'p4NotificationPublicId', value: '' },
    { key: 'p4PortalApplicationPublicId', value: '' },
  ],
  item: [
    authFolder,
    organisationFolder,
    // Roles first: List Roles saves employeeRolePublicId that Create User needs.
    rolesFolder,
    usersFolder,
    phase3Folder,
    phase4HrFolder,
    phase4PortalFolder,
  ],
};

const outDir = path.resolve('postman');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'KFC_HRMS_Backend.postman_collection.json');
fs.writeFileSync(outFile, JSON.stringify(collection, null, 2));
console.log(`Wrote ${outFile}`);
