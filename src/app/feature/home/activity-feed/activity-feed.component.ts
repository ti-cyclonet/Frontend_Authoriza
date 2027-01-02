import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ActivityEvent } from '../../../shared/services/dashboard/dashboard.service';
import { ActivityDay, ActivityGroup, ActivityRow, buildDays } from './activity-text';

const PAGE = 8;

/** Actividad reciente del inicio: qué pasó, con quién y por cuánto, por días. */
@Component({
  selector: 'app-activity-feed',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './activity-feed.component.html',
  styleUrl: './activity-feed.component.css',
})
export class ActivityFeedComponent implements OnChanges {
  @Input({ required: true }) events: ActivityEvent[] = [];

  readonly filters: { key: ActivityGroup | 'all'; label: string }[] = [
    { key: 'all', label: 'Todo' },
    { key: 'money', label: 'Dinero' },
    { key: 'contracts', label: 'Contratos' },
    { key: 'people', label: 'Usuarios' },
    { key: 'access', label: 'Accesos' },
  ];
  filter: ActivityGroup | 'all' = 'all';
  limit = PAGE;
  days: ActivityDay[] = [];
  total = 0;
  /** Lo que llegó en la última actualización se resalta. */
  fresh = new Set<string>();
  private seen: Set<string> | null = null;

  ngOnChanges(): void {
    const ids = this.events.map((e) => e.id);
    this.fresh = new Set(this.seen ? ids.filter((id) => !this.seen!.has(id)) : []);
    this.seen = new Set([...(this.seen || []), ...ids]);
    this.rebuild();
  }

  setFilter(key: ActivityGroup | 'all'): void {
    this.filter = key;
    this.limit = PAGE;
    this.rebuild();
  }

  get expanded(): boolean { return this.limit > PAGE; }

  toggle(): void {
    this.limit = this.expanded ? PAGE : Infinity;
    this.rebuild();
  }

  private rebuild(): void {
    ({ days: this.days, total: this.total } = buildDays(this.events, this.filter, this.limit, new Date()));
  }

  readonly page = PAGE;
  trackDay = (_: number, d: ActivityDay) => d.day;
  trackRow = (_: number, r: ActivityRow) => r.id;
}
