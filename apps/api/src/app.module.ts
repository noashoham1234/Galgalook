import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AssignmentsModule } from './assignments/assignments.module.ts';
import { RepairsModule } from './repairs/repairs.module.ts';
import { ChairRequestsModule } from './chair-requests/chair-requests.module.ts';
import { AuthModule } from './auth/auth.module.ts';
import { APP_CONFIG, type AppConfig } from './config/env.ts';
import { HealthController } from './health/health.controller.ts';
import { PatientsModule } from './patients/patients.module.ts';
import { PrismaModule } from './prisma/prisma.module.ts';
import { SettingsModule } from './settings/settings.module.ts';
import { NotificationsModule } from './notifications/notifications.module.ts';
import { ReceiptsModule } from './receipts/receipts.module.ts';
import { ReceiptScanModule } from './receipt-scan/receipt-scan.module.ts';
import { StocktakesModule } from './stocktakes/stocktakes.module.ts';
import { ChairImportsModule } from './chair-imports/chair-imports.module.ts';
import { UsersModule } from './users/users.module.ts';
import { ReportsModule } from './reports/reports.module.ts';
import { PhysioRequestsModule } from './physio-requests/physio-requests.module.ts';
import { ManagementModule } from './management/management.module.ts';
import { WheelchairsModule } from './wheelchairs/wheelchairs.module.ts';

@Global()
@Module({})
class ConfigModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}

@Module({})
export class AppModule {
  /** The configuration is validated once at startup and passed in explicitly. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [ConfigModule.forRoot(config), PrismaModule, AuthModule, UsersModule, WheelchairsModule, PatientsModule, SettingsModule, NotificationsModule, AssignmentsModule, RepairsModule, ChairRequestsModule, ReceiptsModule, ReceiptScanModule, StocktakesModule, ChairImportsModule, ReportsModule, PhysioRequestsModule, ManagementModule],
      controllers: [HealthController],
    };
  }
}
