import { Injectable } from '@nestjs/common';
import { APP_CONFIG_DEFAULTS, type AppConfigKey } from '@mila/shared';
import { PrismaService } from './prisma.service';

type Values = { [K in AppConfigKey]: (typeof APP_CONFIG_DEFAULTS)[K] extends boolean ? boolean : number };

/** app_config with a 5-second cache. Kill switches are read through here on every live join. */
@Injectable()
export class AppConfigService {
  private cache?: { at: number; values: Values };
  constructor(private readonly prisma: PrismaService) {}

  async all(): Promise<Values> {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.values;
    const rows = await this.prisma.appConfig.findMany();
    const values = { ...APP_CONFIG_DEFAULTS } as Values;
    for (const r of rows) {
      if (r.key in values) (values as Record<string, unknown>)[r.key] = r.value;
    }
    this.cache = { at: Date.now(), values };
    return values;
  }
  async get<K extends AppConfigKey>(key: K): Promise<Values[K]> {
    return (await this.all())[key];
  }
  invalidate() {
    this.cache = undefined;
  }
}
