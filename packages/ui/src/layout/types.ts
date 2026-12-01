import type { ComponentType } from 'react';

export type IconComponent = ComponentType<{ className?: string }>;

export interface NavLinkItem {
  label: string;
  to: string;
  icon: IconComponent;
  badge?: string | number;
}

export interface NavGroupItem {
  label: string;
  icon: IconComponent;
  children: NavLinkItem[];
}

export type NavItem = NavLinkItem | NavGroupItem;

export const isNavGroup = (item: NavItem): item is NavGroupItem => 'children' in item;
