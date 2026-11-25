import { Module } from '@nestjs/common';
import { PatientsController, PlacesController } from './patients.controller.ts';
import { PatientsService } from './patients.service.ts';
import { PlacesService } from './places.service.ts';

@Module({
  controllers: [PatientsController, PlacesController],
  providers: [PatientsService, PlacesService],
})
export class PatientsModule {}
