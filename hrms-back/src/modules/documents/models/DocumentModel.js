import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class DocumentModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('documents')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async findByStorageKey(companyId, storageKey, db = knex) {
    return db('documents')
      .where({ company_id: companyId, storage_key: storageKey })
      .first();
  }

  async listByCompany(companyId, { page = 1, pageSize = 25, search, categoryId, uploadStatus } = {}, db = knex) {
    let query = db('documents').where({ 'documents.company_id': companyId });

    if (search) {
      query = query.where('documents.original_filename', 'like', `%${search}%`);
    }

    if (categoryId) {
      query = query.where('documents.category_id', categoryId);
    }

    if (uploadStatus) {
      query = query.where('documents.upload_status', uploadStatus);
    }

    const countResult = await query.clone().count('documents.id as total').first();
    const total = Number(countResult.total);

    const documents = await query
      .leftJoin('document_categories', function () {
        this.on('documents.category_id', 'document_categories.id')
          .andOn('documents.company_id', 'document_categories.company_id');
      })
      .leftJoin('users', 'documents.uploaded_by_user_id', 'users.id')
      .select(
        'documents.id',
        'documents.public_id',
        'documents.original_filename',
        'documents.storage_key',
        'documents.mime_type',
        'documents.file_size',
        'documents.upload_status',
        'documents.access_classification',
        'documents.created_at',
        'documents.checksum',
        'document_categories.public_id as category_public_id',
        'document_categories.name as category_name',
        'users.public_id as uploader_public_id',
        'users.first_name as uploader_first_name',
        'users.last_name as uploader_last_name',
      )
      .orderBy('documents.created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: documents,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async listByEmployee(companyId, employeeId, db = knex) {
    return db('documents')
      .join('employee_documents', function () {
        this.on('documents.id', 'employee_documents.document_id')
          .andOn('documents.company_id', 'employee_documents.company_id');
      })
      .leftJoin('document_categories', function () {
        this.on('documents.category_id', 'document_categories.id')
          .andOn('documents.company_id', 'document_categories.company_id');
      })
      .where({
        'documents.company_id': companyId,
        'employee_documents.employee_id': employeeId,
        'documents.upload_status': 'available',
      })
      .select(
        'documents.id',
        'documents.public_id',
        'documents.original_filename',
        'documents.mime_type',
        'documents.file_size',
        'documents.created_at',
        'document_categories.name as category_name',
      )
      .orderBy('documents.created_at', 'desc');
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('documents').insert({
      company_id: companyId,
      public_id: publicId,
      category_id: data.category_id || null,
      original_filename: data.original_filename,
      storage_key: data.storage_key,
      mime_type: data.mime_type,
      file_size: data.file_size,
      checksum: data.checksum || null,
      uploaded_by_user_id: data.uploaded_by_user_id,
      access_classification: data.access_classification || 'internal',
      upload_status: data.upload_status || 'quarantined',
    });

    return db('documents').where({ company_id: companyId, id }).first();
  }

  async updateStatus(companyId, publicId, status, db = knex) {
    await db('documents')
      .where({ company_id: companyId, public_id: publicId })
      .update({ upload_status: status, updated_at: db.fn.now() });

    return db('documents').where({ company_id: companyId, public_id: publicId }).first();
  }

  async linkToEmployee(companyId, employeeId, documentId, db = knex) {
    await db('employee_documents')
      .insert({
        public_id: crypto.randomUUID(),
        company_id: companyId,
        employee_id: employeeId,
        document_id: documentId,
      })
      .onConflict(['company_id', 'employee_id', 'document_id'])
      .ignore();

    return db('employee_documents')
      .where({ company_id: companyId, employee_id: employeeId, document_id: documentId })
      .first();
  }

  async unlinkFromEmployee(companyId, employeeId, documentId, db = knex) {
    await db('employee_documents')
      .where({ company_id: companyId, employee_id: employeeId, document_id: documentId })
      .del();
  }
}

export default new DocumentModel();
