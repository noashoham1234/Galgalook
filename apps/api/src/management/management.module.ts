import { Module } from '@nestjs/common';
import { ManagementController } from './management.controller.ts';

@Module({ controllers: [ManagementController] })
export class ManagementModule {}
