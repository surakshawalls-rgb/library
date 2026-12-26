import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DigitalLibraryService, ResourceLink } from '../../services/digital-library.service';

@Component({
  selector: 'app-digital-library',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './digital-library.component.html',
  styleUrls: ['./digital-library.component.css'],
})
export class DigitalLibraryComponent implements OnInit {
  resourceLinks: ResourceLink[] = [];
  categoryFilters: { name: string; count: number }[] = [];
  searchQuery = '';
  selectedCategory = 'all';

  constructor(private digitalLibrary: DigitalLibraryService) {}

  ngOnInit(): void {
    this.resourceLinks = this.digitalLibrary.getOfficialResourceLinks();
    const counts = new Map<string, number>();
    for (const r of this.resourceLinks) {
      const cat = r.category || 'General';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    this.categoryFilters = [
      { name: 'all', count: this.resourceLinks.length },
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([name, count]) => ({ name, count })),
    ];
  }

  get filteredResources(): ResourceLink[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.resourceLinks.filter((r) => {
      if (this.selectedCategory !== 'all' && r.category !== this.selectedCategory) {
        return false;
      }
      if (!q) return true;
      return [r.title, r.description, r.category, r.url].join(' ').toLowerCase().includes(q);
    });
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.selectedCategory = 'all';
  }
}
