import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.ts';
import { writeAudit, type AuditEntry, type DbWriter } from './write-audit.ts';

export { writeAudit, type AuditEntry, type DbWriter } from './write-audit.ts';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pass a transaction client to record the entry atomically with the change. */
  log(entry: AuditEntry, db: DbWriter = this.prisma) {
    return writeAudit(db, entry);
  }
}
