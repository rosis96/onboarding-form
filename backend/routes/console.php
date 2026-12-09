<?php

use App\Jobs\SendFormReminders;
use Illuminate\Support\Facades\Schedule;

Schedule::job(new SendFormReminders)->hourly()->withoutOverlapping()->name('form-reminders');
Schedule::command('revcadence:prune')->dailyAt('03:15')->withoutOverlapping();
Schedule::command('queue:prune-failed --hours=720')->weekly();
