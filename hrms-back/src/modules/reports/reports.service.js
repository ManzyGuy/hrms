import knex from '../../database/knex.js';
import { BadRequestError } from '../../utils/errors.js';

async function resolveOptionalReference(companyId, table, publicId) {
  if (!publicId) return null;
  const row = await knex(table).where({ company_id: companyId, public_id: publicId }).first();
  if (!row || !row.is_active) {
    throw new BadRequestError('Filter record not found in the active company');
  }
  return row;
}

function applyEmployeeAssignmentFilters(query, companyId, branchId, departmentId) {
  if (branchId) {
    query.whereExists(function () {
      this.select(knex.raw(1))
        .from('employee_assignments as a')
        .where('a.company_id', companyId)
        .where('a.is_primary', true)
        .whereNull('a.effective_to')
        .where('a.branch_id', branchId)
        .whereRaw('a.employee_id = e.id');
    });
  }
  if (departmentId) {
    query.whereExists(function () {
      this.select(knex.raw(1))
        .from('employee_assignments as a')
        .where('a.company_id', companyId)
        .where('a.is_primary', true)
        .whereNull('a.effective_to')
        .where('a.department_id', departmentId)
        .whereRaw('a.employee_id = e.id');
    });
  }
}

async function headcountByAssignment(companyId, table, alias, fkColumn, branchId, departmentId) {
  const query = knex('employees as e')
    .join('employee_assignments as a', function () {
      this.on('a.employee_id', 'e.id').andOn('a.company_id', 'e.company_id');
    })
    .join(`${table} as ${alias}`, function () {
      this.on(`a.${fkColumn}`, `${alias}.id`).andOn('a.company_id', `${alias}.company_id`);
    })
    .where({
      'e.company_id': companyId,
      'e.is_active': true,
      'a.is_primary': true,
      'a.is_active': true,
    })
    .whereNull('a.effective_to')
    .groupBy(`${alias}.id`, `${alias}.public_id`, `${alias}.name`)
    .orderBy(`${alias}.name`)
    .select(
      `${alias}.public_id`,
      `${alias}.name`,
      knex.raw('COUNT(DISTINCT e.id) as headcount'),
    );

  applyEmployeeAssignmentFilters(query, companyId, branchId, departmentId);
  const rows = await query;
  return rows.map((row) => ({
    public_id: row.public_id,
    name: row.name,
    headcount: Number(row.headcount),
  }));
}

export async function getWorkforceReport(companyId, { branch_public_id, department_public_id }) {
  const branch = await resolveOptionalReference(companyId, 'branches', branch_public_id);
  const department = await resolveOptionalReference(companyId, 'departments', department_public_id);
  const branchId = branch?.id || null;
  const departmentId = department?.id || null;

  const baseEmployees = () => {
    const query = knex('employees as e').where({
      'e.company_id': companyId,
      'e.is_active': true,
    });
    applyEmployeeAssignmentFilters(query, companyId, branchId, departmentId);
    return query;
  };

  const totalRow = await baseEmployees().count('e.id as total').first();
  const total = Number(totalRow.total);

  const [byBranch, byDepartment, byDesignation] = await Promise.all([
    headcountByAssignment(companyId, 'branches', 'b', 'branch_id', branchId, departmentId),
    headcountByAssignment(companyId, 'departments', 'd', 'department_id', branchId, departmentId),
    headcountByAssignment(companyId, 'designations', 'ds', 'designation_id', branchId, departmentId),
  ]);

  const genderRows = await baseEmployees()
    .groupBy('e.gender')
    .select('e.gender', knex.raw('COUNT(e.id) as headcount'))
    .orderBy('e.gender');
  const byGender = genderRows.map((row) => ({
    gender: row.gender || 'unspecified',
    headcount: Number(row.headcount),
  }));

  // Current employment status comes from each employee's latest employment record.
  const statusRows = await knex('employment_records as er')
    .join(
      knex('employment_records')
        .where({ company_id: companyId, is_active: true })
        .groupBy('employee_id')
        .select('employee_id', knex.raw('MAX(start_date) as latest_start'))
        .as('latest'),
      function () {
        this.on('er.employee_id', 'latest.employee_id').andOn('er.start_date', 'latest.latest_start');
      },
    )
    .where({ 'er.company_id': companyId, 'er.is_active': true })
    .whereExists(function () {
      this.select(knex.raw(1))
        .from('employees as e')
        .where('e.company_id', companyId)
        .where('e.is_active', true)
        .whereRaw('e.id = er.employee_id');
    })
    .groupBy('er.employment_status')
    .select('er.employment_status', knex.raw('COUNT(DISTINCT er.employee_id) as headcount'))
    .orderBy('er.employment_status');

  const statusFiltered = statusRows.map((row) => ({
    employment_status: row.employment_status,
    headcount: Number(row.headcount),
  }));

  return {
    generated_at: new Date().toISOString(),
    total_employees: total,
    filters: {
      branch: branch ? { public_id: branch.public_id, name: branch.name } : null,
      department: department ? { public_id: department.public_id, name: department.name } : null,
    },
    headcount_by_branch: byBranch,
    headcount_by_department: byDepartment,
    headcount_by_designation: byDesignation,
    headcount_by_employment_status: statusFiltered,
    headcount_by_gender: byGender,
  };
}

// ── Leave reports ────────────────────────────────────────────────────────────

function applyLeaveReportFilters(
  query,
  companyId,
  { branchId, departmentId, leaveTypeId, fromDate, toDate },
) {
  if (branchId) {
    query.whereExists(function () {
      this.select(knex.raw(1))
        .from('employee_assignments as a')
        .where('a.company_id', companyId)
        .where('a.is_primary', true)
        .where('a.is_active', true)
        .whereNull('a.effective_to')
        .where('a.branch_id', branchId)
        .whereRaw('a.employee_id = la.employee_id');
    });
  }
  if (departmentId) {
    query.whereExists(function () {
      this.select(knex.raw(1))
        .from('employee_assignments as a')
        .where('a.company_id', companyId)
        .where('a.is_primary', true)
        .where('a.is_active', true)
        .whereNull('a.effective_to')
        .where('a.department_id', departmentId)
        .whereRaw('a.employee_id = la.employee_id');
    });
  }
  if (leaveTypeId) query.where('la.leave_type_id', leaveTypeId);
  query.where('la.start_date', '<=', toDate).andWhere('la.end_date', '>=', fromDate);
}

function leaveReportBase(companyId, filters) {
  const query = knex('leave_applications as la')
    .join('employees as e', function () {
      this.on('la.employee_id', 'e.id').andOn('la.company_id', 'e.company_id');
    })
    .where({ 'la.company_id': companyId, 'e.is_active': true });
  applyLeaveReportFilters(query, companyId, filters);
  return query;
}

function leaveUsageBase(companyId, filters) {
  const query = knex('leave_transactions as t')
    .join('leave_applications as la', function () {
      this.on('t.leave_application_id', 'la.id').andOn('t.company_id', 'la.company_id');
    })
    .join('employees as e', function () {
      this.on('la.employee_id', 'e.id').andOn('la.company_id', 'e.company_id');
    })
    .where({ 't.company_id': companyId, 't.transaction_type': 'usage', 'e.is_active': true });
  applyLeaveReportFilters(query, companyId, filters);
  return query;
}

export async function getLeaveReport(
  companyId,
  { branch_public_id, department_public_id, leave_type_public_id, from, to },
) {
  const branch = await resolveOptionalReference(companyId, 'branches', branch_public_id);
  const department = await resolveOptionalReference(companyId, 'departments', department_public_id);
  const leaveType = await resolveOptionalReference(companyId, 'leave_types', leave_type_public_id);
  const year = new Date().getUTCFullYear();
  const fromDate = from || `${year}-01-01`;
  const toDate = to || new Date().toISOString().slice(0, 10);
  if (toDate < fromDate) throw new BadRequestError('The to date must be on or after the from date');

  const filters = {
    branchId: branch?.id || null,
    departmentId: department?.id || null,
    leaveTypeId: leaveType?.id || null,
    fromDate,
    toDate,
  };

  const statusRows = await leaveReportBase(companyId, filters)
    .groupBy('la.status')
    .select(
      'la.status',
      knex.raw('COUNT(la.id) as applications'),
      knex.raw('COALESCE(SUM(la.total_days), 0) as days'),
    );

  const summary = {
    applications_total: 0,
    days_requested: 0,
    pending: { applications: 0, days: 0 },
    approved: { applications: 0, days: 0 },
    rejected: { applications: 0, days: 0 },
    returned: { applications: 0, days: 0 },
    cancelled: { applications: 0, days: 0 },
  };
  for (const row of statusRows) {
    const applications = Number(row.applications);
    const days = Number(row.days);
    summary.applications_total += applications;
    summary.days_requested += days;
    if (summary[row.status]) summary[row.status] = { applications, days };
  }
  summary.days_requested = round2(summary.days_requested);

  const usageRows = await leaveUsageBase(companyId, filters)
    .join('leave_types as lt', function () {
      this.on('la.leave_type_id', 'lt.id').andOn('la.company_id', 'lt.company_id');
    })
    .groupBy('lt.id', 'lt.public_id', 'lt.name', 'lt.code')
    .select(
      'lt.id',
      'lt.public_id',
      'lt.name',
      'lt.code',
      knex.raw('ABS(COALESCE(SUM(t.days), 0)) as taken_days'),
    );
  const takenByLeaveType = new Map(usageRows.map((row) => [row.id, Number(row.taken_days)]));

  const leaveTypeRows = await leaveReportBase(companyId, filters)
    .join('leave_types as lt', function () {
      this.on('la.leave_type_id', 'lt.id').andOn('la.company_id', 'lt.company_id');
    })
    .groupBy('lt.id', 'lt.public_id', 'lt.name', 'lt.code')
    .select(
      'lt.id',
      'lt.public_id',
      'lt.name',
      'lt.code',
      knex.raw('COUNT(la.id) as applications'),
      knex.raw("COALESCE(SUM(CASE WHEN la.status = 'approved' THEN la.total_days ELSE 0 END), 0) as approved_days"),
      knex.raw("COALESCE(SUM(CASE WHEN la.status = 'pending' THEN la.total_days ELSE 0 END), 0) as pending_days"),
      knex.raw("COALESCE(SUM(CASE WHEN la.status = 'rejected' THEN la.total_days ELSE 0 END), 0) as rejected_days"),
    )
    .orderBy('lt.name');

  const byLeaveType = leaveTypeRows.map((row) => ({
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    applications: Number(row.applications),
    approved_days: round2(row.approved_days),
    pending_days: round2(row.pending_days),
    rejected_days: round2(row.rejected_days),
    taken_days: round2(takenByLeaveType.get(row.id) || 0),
  }));

  const assignmentGroup = (table, alias, fkColumn, usage) => {
    const base = usage ? leaveUsageBase(companyId, filters) : leaveReportBase(companyId, filters);
    if (usage) {
      base.leftJoin('employee_assignments as a', function () {
        this.on('a.employee_id', 'la.employee_id')
          .andOn('a.company_id', 'la.company_id')
          .andOnVal('a.is_primary', '=', true)
          .andOnVal('a.is_active', '=', true)
          .andOnNull('a.effective_to');
      });
    } else {
      base.leftJoin('employee_assignments as a', function () {
        this.on('a.employee_id', 'la.employee_id')
          .andOn('a.company_id', 'la.company_id')
          .andOnVal('a.is_primary', '=', true)
          .andOnVal('a.is_active', '=', true)
          .andOnNull('a.effective_to');
      });
    }
    base.leftJoin(`${table} as g`, function () {
      this.on(`a.${fkColumn}`, 'g.id').andOn('a.company_id', 'g.company_id');
    });
    const columns = [
      'g.id',
      'g.public_id',
      'g.name',
      knex.raw('COUNT(DISTINCT la.employee_id) as employees'),
      knex.raw('COUNT(DISTINCT la.id) as applications'),
      knex.raw("COALESCE(SUM(CASE WHEN la.status = 'approved' THEN la.total_days ELSE 0 END), 0) as approved_days"),
      knex.raw("COALESCE(SUM(CASE WHEN la.status = 'pending' THEN la.total_days ELSE 0 END), 0) as pending_days"),
      knex.raw(usage ? 'ABS(COALESCE(SUM(t.days), 0)) as taken_days' : '0 as taken_days'),
    ];
    return base
      .groupBy('g.id', 'g.public_id', 'g.name')
      .select(...columns)
      .orderBy('g.name');
  };

  const buildGroup = async (table, alias, fkColumn) => {
    const rows = await assignmentGroup(table, alias, fkColumn, false);
    const usageRowsByGroup = await assignmentGroup(table, alias, fkColumn, true);
    const takenByGroup = new Map(
      usageRowsByGroup.map((row) => [
        row.public_id ?? 'unassigned',
        round2(row.taken_days),
      ]),
    );
    return rows.map((row) => ({
      public_id: row.public_id ?? null,
      name: row.name ?? 'Unassigned',
      employees: Number(row.employees),
      applications: Number(row.applications),
      approved_days: round2(row.approved_days),
      pending_days: round2(row.pending_days),
      taken_days: round2(takenByGroup.get(row.public_id ?? 'unassigned') || 0),
    }));
  };

  const [byDepartment, byBranch] = await Promise.all([
    buildGroup('departments', 'd', 'department_id'),
    buildGroup('branches', 'b', 'branch_id'),
  ]);

  return {
    generated_at: new Date().toISOString(),
    filters: {
      branch: branch ? { public_id: branch.public_id, name: branch.name } : null,
      department: department ? { public_id: department.public_id, name: department.name } : null,
      leave_type: leaveType ? { public_id: leaveType.public_id, name: leaveType.name } : null,
      from: fromDate,
      to: toDate,
    },
    summary,
    by_leave_type: byLeaveType,
    by_department: byDepartment,
    by_branch: byBranch,
  };
}

export async function getLeaveBalanceReport(
  companyId,
  { branch_public_id, department_public_id, leave_type_public_id, page = 1, pageSize = 25 },
) {
  const branch = await resolveOptionalReference(companyId, 'branches', branch_public_id);
  const department = await resolveOptionalReference(companyId, 'departments', department_public_id);
  const leaveType = await resolveOptionalReference(companyId, 'leave_types', leave_type_public_id);

  const query = knex('leave_balances as b')
    .join('employees as e', function () {
      this.on('b.employee_id', 'e.id').andOn('b.company_id', 'e.company_id');
    })
    .join('leave_types as lt', function () {
      this.on('b.leave_type_id', 'lt.id').andOn('b.company_id', 'lt.company_id');
    })
    .where({ 'b.company_id': companyId, 'b.is_active': true, 'e.is_active': true });

  if (leaveType) query.where('b.leave_type_id', leaveType.id);
  const addAssignmentFilter = (column, value) => {
    if (!value) return;
    query.whereExists(function () {
      this.select(knex.raw(1))
        .from('employee_assignments as a')
        .where('a.company_id', companyId)
        .where('a.is_primary', true)
        .where('a.is_active', true)
        .whereNull('a.effective_to')
        .where(`a.${column}`, value)
        .whereRaw('a.employee_id = b.employee_id');
    });
  };
  addAssignmentFilter('branch_id', branch?.id);
  addAssignmentFilter('department_id', department?.id);

  const countRow = await query.clone().count('b.id as total').first();
  const total = Number(countRow.total);

  const rows = await query
    .select(
      'b.*',
      'e.public_id as employee_public_id',
      'e.employee_number',
      'e.first_name as employee_first_name',
      'e.last_name as employee_last_name',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
      'lt.code as leave_type_code',
    )
    .orderBy('e.last_name')
    .orderBy('e.first_name')
    .orderBy('lt.name')
    .orderBy('b.cycle_start_date', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    generated_at: new Date().toISOString(),
    data: rows.map((row) => ({
      employee: {
        public_id: row.employee_public_id,
        employee_number: row.employee_number,
        first_name: row.employee_first_name,
        last_name: row.employee_last_name,
      },
      leave_type: {
        public_id: row.leave_type_public_id,
        name: row.leave_type_name,
        code: row.leave_type_code,
      },
      cycle_start_date: row.cycle_start_date,
      cycle_end_date: row.cycle_end_date,
      allocated_days: Number(row.allocated_days),
      accrued_days: Number(row.accrued_days),
      carried_forward_days: Number(row.carried_forward_days),
      pending_days: Number(row.pending_days),
      taken_days: Number(row.taken_days),
      available_days: Number(row.available_days),
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

function round2(value) {
  return Number(Number(value || 0).toFixed(2));
}
