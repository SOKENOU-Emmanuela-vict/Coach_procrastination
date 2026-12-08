export class Habit {
    constructor(idOrConfig, title, skillId, importance, minTime, idealTime, weeklyGoal) {
        if (typeof idOrConfig === 'object' && idOrConfig !== null) {
            const config = idOrConfig;
            this.id = config.id || `hab_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
            this.title = config.title || '';
            this.skillId = config.skillId || config.domain || 'perso';
            this.domain = config.domain || config.skillId || 'perso';
            this.importance = config.importance || config.priority || 'medium';
            this.priority = config.priority || config.importance || 'medium';
            this.minTime = config.minTime || config.duration || 15;
            this.idealTime = config.idealTime || 'Matin';
            this.weeklyGoal = config.weeklyGoal || config.target || 7;
            this.target = config.target || config.weeklyGoal || 7;
            this.streak = config.streak || 0;
            this.completedToday = !!config.completedToday;
        } else {
            this.id = idOrConfig;
            this.title = title || '';
            this.skillId = skillId || 'perso';
            this.domain = skillId || 'perso';
            this.importance = importance || 'Moyenne';
            this.priority = importance || 'medium';
            this.minTime = minTime || 15;
            this.idealTime = idealTime || 'Matin';
            this.weeklyGoal = weeklyGoal || 7;
            this.target = weeklyGoal || 7;
            this.streak = 0;
            this.completedToday = false;
        }
    }
}
