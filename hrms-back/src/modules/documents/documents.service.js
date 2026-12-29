import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import env from '../../config/env.js';
import DocumentModel from './models/DocumentModel.js';
import DocumentCategoryModel from './models/DocumentCategoryModel.js';
import EmployeeModel from '../employees/models/EmployeeModel.js';
import PermissionModel from '../users/models/PermissionModel.js';
import { saveStoredFile, readStoredFile, deleteStoredFile } from '../../utils/fileStorage.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';

const ALLOWED_TYPES = {
  'application/pdf': { ext: '.pdf', magic: 'pdf' },
  'image/png': { ext: '.png', magic: 'png' },
  'image/jpeg': { ext: '.jpg', magic: 'jpeg' },
  'image/webp': { ext: '.webp', magic: 'webp' },
  'text/plain': { ext: '.txt', magic: 'none' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: '.docx', magic: 'zip' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: '.xlsx', magic: 'zip' },
};

const ACCESS_CLASSIFICATIONS = ['public', 'internal', 'confidential', 'restricted'];

function isDuplicateError(err) {
  return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062;
}

function hasMagic(buffer, kind) {
  if (kind === 'none') return true;
  if (kind === 'pdf') return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  if (kind === 'png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (kind === 'jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (kind === 'webp') {
    return buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  }
  if (kind === 'zip') return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  return false;
}

export function validateFileSignature(buffer, mimeType) {
  const type = ALLOWED_TYPES[mimeType];
  if (!type) throw new BadRequestError('File type is not allowed');
  if (!buffer || buffer.length === 0) throw new BadRequestError('File is empty');
  if (buffer.length > env.DOCUMENT_MAX_BYTES) throw new BadRequestError('File exceeds the maximum size');
  if (!hasMagic(buffer, type.magic)) {
    throw new BadRequestError('File content does not match its MIME type');
  }
  return type;
}

function serializeCategory(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    description: row.description,
    is_active: !!row.is_active,
    created_at: row.created_at,
  };
}

function serializeDocument(row) {
  return {
    public_id: row.public_id,
    original_filename: row.original_filename,
    mime_type: row.mime_type,
    file_size: Number(row.file_size),
    checksum: row.checksum,
    upload_status: row.upload_status,
    access_classification: row.access_classification,
    category: row.category_public_id
      ? { public_id: row.category_public_id, name: row.category_name }
      : null,
    uploaded_by: row.uploader_public_id
      ? {
          public_id: row.uploader_public_id,
          first_name: row.uploader_first_name,
          last_name: row.uploader_last_name,
        }
      : row.uploader_first_name
        ? { first_name: row.uploader_first_name, last_name: row.uploader_last_name }
        : null,
    created_at: row.created_at,
  };
}

// ── Categories ───────────────────────────────────────────────────────────────

export async function listCategories(companyId) {
  const rows = await DocumentCategoryModel.listByCompany(companyId);
  return rows.map((row) => ({
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    description: row.description,
  }));
}

export async function createCategory(companyId, data) {
  try {
    const created = await DocumentCategoryModel.create(companyId, data);
    return serializeCategory(created);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Document category code already exists');
    throw err;
  }
}

async function requireCategory(companyId, publicId, includeInactive = false) {
  const row = await DocumentCategoryModel.findByPublicId(companyId, publicId);
  if (row) return row;
  if (includeInactive) {
    const any = await knex('document_categories')
      .where({ company_id: companyId, public_id: publicId })
      .first();
    if (any) return any;
  }
  throw new NotFoundError('Document category not found');
}

export async function updateCategory(companyId, publicId, data) {
  await requireCategory(companyId, publicId);
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.code !== undefined) payload.code = data.code;
  if (data.description !== undefined) payload.description = data.description;
  if (data.is_active !== undefined) payload.is_active = data.is_active;

  try {
    const row = await DocumentCategoryModel.update(companyId, publicId, payload);
    return serializeCategory(row);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Document category code already exists');
    throw err;
  }
}

export async function deactivateCategory(companyId, publicId) {
  await requireCategory(companyId, publicId);
  const row = await DocumentCategoryModel.update(companyId, publicId, { is_active: false });
  return serializeCategory(row);
}

// ── Documents ────────────────────────────────────────────────────────────────

export async function listDocuments(companyId, { page, pageSize, search, category_public_id, upload_status, access_classification }) {
  let categoryId;
  if (category_public_id) {
    const category = await requireCategory(companyId, category_public_id, true);
    categoryId = category.id;
  }
  const result = await DocumentModel.listByCompany(companyId, {
    page,
    pageSize,
    search,
    categoryId,
    uploadStatus: upload_status,
  });
  let rows = result.data;
  if (access_classification) {
    rows = rows.filter((row) => row.access_classification === access_classification);
  }
  return { data: rows.map(serializeDocument), pagination: result.pagination };
}

export async function getDocument(companyId, publicId) {
  const row = await knex('documents as d')
    .leftJoin('document_categories as c', function () {
      this.on('d.category_id', 'c.id').andOn('d.company_id', 'c.company_id');
    })
    .leftJoin('users as u', 'd.uploaded_by_user_id', 'u.id')
    .where({ 'd.company_id': companyId, 'd.public_id': publicId })
    .select(
      'd.public_id',
      'd.original_filename',
      'd.mime_type',
      'd.file_size',
      'd.checksum',
      'd.upload_status',
      'd.access_classification',
      'd.created_at',
      'c.public_id as category_public_id',
      'c.name as category_name',
      'u.public_id as uploader_public_id',
      'u.first_name as uploader_first_name',
      'u.last_name as uploader_last_name',
    )
    .first();
  if (!row) throw new NotFoundError('Document not found');
  return serializeDocument(row);
}

export async function uploadDocument(companyId, actorUser, input) {
  const { buffer, originalFilename, mimeType, categoryPublicId, accessClassification, employeePublicId } = input;

  const type = validateFileSignature(buffer, mimeType);
  const classification = accessClassification || 'internal';
  if (!ACCESS_CLASSIFICATIONS.includes(classification)) {
    throw new BadRequestError('Invalid access classification');
  }

  let category = null;
  if (categoryPublicId) {
    category = await requireCategory(companyId, categoryPublicId);
  }

  let employee = null;
  if (employeePublicId) {
    employee = await EmployeeModel.findByPublicId(companyId, employeePublicId);
    if (!employee) throw new BadRequestError('Employee not found in the active company');
  }

  const publicId = crypto.randomUUID();
  const storageKey = `documents/company/${companyId}/${publicId}${type.ext}`;
  const checksum = crypto.createHash('sha256').update(buffer).digest('hex');

  await saveStoredFile(storageKey, buffer);

  try {
    const created = await knex.transaction(async (trx) => {
      const document = await DocumentModel.create(
        companyId,
        {
          public_id: publicId,
          category_id: category?.id || null,
          original_filename: originalFilename,
          storage_key: storageKey,
          mime_type: mimeType,
          file_size: buffer.length,
          checksum,
          uploaded_by_user_id: actorUser.id,
          access_classification: classification,
          upload_status: 'available',
        },
        trx,
      );
      if (employee) {
        await DocumentModel.linkToEmployee(companyId, employee.id, document.id, trx);
      }
      return document;
    });
    return {
      document: await getDocument(companyId, created.public_id),
      employee_public_id: employee?.public_id ?? null,
    };
  } catch (err) {
    await deleteStoredFile(storageKey).catch(() => {});
    throw err;
  }
}

export async function updateDocument(companyId, publicId, data) {
  const existing = await DocumentModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Document not found');

  const payload = {};
  if (data.access_classification !== undefined) {
    if (!ACCESS_CLASSIFICATIONS.includes(data.access_classification)) {
      throw new BadRequestError('Invalid access classification');
    }
    payload.access_classification = data.access_classification;
  }
  if (data.category_public_id !== undefined) {
    if (data.category_public_id === null) {
      payload.category_id = null;
    } else {
      const category = await requireCategory(companyId, data.category_public_id);
      payload.category_id = category.id;
    }
  }
  if (Object.keys(payload).length > 0) {
    await knex('documents')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  return getDocument(companyId, publicId);
}

async function canAccessDocument(companyId, actorUser, documentRow) {
  const canRead = await PermissionModel.userHasPermission(actorUser.id, companyId, 'documents.read');
  const canManage = await PermissionModel.userHasPermission(actorUser.id, companyId, 'documents.manage');

  if (documentRow.access_classification === 'restricted') {
    return canManage;
  }
  if (canRead) return true;

  const canReadSelf = await PermissionModel.userHasPermission(actorUser.id, companyId, 'employees.read_self');
  if (!canReadSelf) return false;

  // Employees may view documents linked to their own employee record.
  const link = await knex('employee_documents as ed')
    .join('employee_accounts as ea', function () {
      this.on('ed.employee_id', 'ea.employee_id').andOn('ed.company_id', 'ea.company_id');
    })
    .where({
      'ed.company_id': companyId,
      'ed.document_id': documentRow.id,
      'ea.user_id': actorUser.id,
    })
    .first('ed.id');
  return !!link;
}

export async function getDocumentForDownload(companyId, publicId, actorUser) {
  const documentRow = await DocumentModel.findByPublicId(companyId, publicId);
  if (!documentRow) throw new NotFoundError('Document not found');
  if (documentRow.upload_status !== 'available') {
    throw new BadRequestError('Document is not available for download');
  }
  const allowed = await canAccessDocument(companyId, actorUser, documentRow);
  if (!allowed) throw new ForbiddenError();

  const buffer = await readStoredFile(documentRow.storage_key);
  return { document: documentRow, buffer };
}

export async function listEmployeeDocuments(companyId, employeePublicId, actorUser) {
  const employee = await EmployeeModel.findByPublicId(companyId, employeePublicId);
  if (!employee) throw new NotFoundError('Employee not found');

  const canRead = await PermissionModel.userHasPermission(actorUser.id, companyId, 'documents.read');
  if (!canRead) {
    const canReadSelf = await PermissionModel.userHasPermission(actorUser.id, companyId, 'employees.read_self');
    const own = canReadSelf
      ? await knex('employee_accounts')
          .where({ company_id: companyId, employee_id: employee.id, user_id: actorUser.id })
          .first('id')
      : null;
    if (!own) throw new ForbiddenError();
  }

  const rows = await DocumentModel.listByEmployee(companyId, employee.id);
  return rows.map((row) => ({
    public_id: row.public_id,
    original_filename: row.original_filename,
    mime_type: row.mime_type,
    file_size: Number(row.file_size),
    category: row.category_name ? { name: row.category_name } : null,
    created_at: row.created_at,
  }));
}

export async function unlinkEmployeeDocument(companyId, employeePublicId, documentPublicId) {
  const employee = await EmployeeModel.findByPublicId(companyId, employeePublicId);
  if (!employee) throw new NotFoundError('Employee not found');
  const document = await DocumentModel.findByPublicId(companyId, documentPublicId);
  if (!document) throw new NotFoundError('Document not found');

  const link = await knex('employee_documents')
    .where({ company_id: companyId, employee_id: employee.id, document_id: document.id })
    .first();
  if (!link) throw new NotFoundError('Document is not linked to this employee');

  await DocumentModel.unlinkFromEmployee(companyId, employee.id, document.id);
  return { employee_public_id: employee.public_id, document_public_id: document.public_id, linked: false };
}
