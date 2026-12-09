import { Module } from '@nestjs/common';
import { PdfService } from './pdf.service.ts';
import { ReportsController } from './reports.controller.ts';

@Module({ controllers: [ReportsController], providers: [PdfService] })
export class ReportsModule {}
