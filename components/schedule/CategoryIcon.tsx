import React from 'react';
import { CalendarOff, Coffee, Flag, Lock, Palmtree, Users } from 'lucide-react';
import type { ScheduleBlockCategoryMeta } from '../../domain/scheduleBlock/categories';

interface CategoryIconProps {
  iconName: ScheduleBlockCategoryMeta['iconName'];
  size?: number;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  iconName,
  size = 14,
  className = '',
}) => {
  switch (iconName) {
    case 'calendar_off':
      return <CalendarOff size={size} className={className} />;
    case 'palmtree':
      return <Palmtree size={size} className={className} />;
    case 'flag':
      return <Flag size={size} className={className} />;
    case 'coffee':
      return <Coffee size={size} className={className} />;
    case 'users':
      return <Users size={size} className={className} />;
    case 'lock':
    default:
      return <Lock size={size} className={className} />;
  }
};
