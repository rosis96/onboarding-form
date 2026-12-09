<?php

namespace Tests\Unit;

use App\Services\Forms\ConditionEvaluator;
use PHPUnit\Framework\TestCase;

class ConditionEvaluatorTest extends TestCase
{
    public function test_empty_conditions_always_pass(): void
    {
        $this->assertTrue((new ConditionEvaluator)->passes(null, []));
    }

    public function test_nested_and_or_groups(): void
    {
        $evaluator = new ConditionEvaluator;
        $condition = ['logic' => 'and', 'rules' => [
            ['field' => 'has_team', 'operator' => 'equals', 'value' => 'yes'],
            ['logic' => 'or', 'rules' => [
                ['field' => 'size', 'operator' => 'greater_than', 'value' => 10],
                ['field' => 'channels', 'operator' => 'includes_option', 'value' => 'email'],
            ]],
        ]];

        $this->assertTrue($evaluator->passes($condition, ['has_team' => 'yes', 'size' => 25]));
        $this->assertTrue($evaluator->passes($condition, ['has_team' => 'yes', 'size' => 2, 'channels' => ['email']]));
        $this->assertFalse($evaluator->passes($condition, ['has_team' => 'yes', 'size' => 2, 'channels' => ['phone']]));
        $this->assertFalse($evaluator->passes($condition, ['has_team' => 'no', 'size' => 25]));
    }

    public function test_emptiness_operators(): void
    {
        $evaluator = new ConditionEvaluator;

        $this->assertTrue($evaluator->evaluateRule(['field' => 'a', 'operator' => 'is_empty'], ['a' => []]));
        $this->assertTrue($evaluator->evaluateRule(['field' => 'a', 'operator' => 'is_not_empty'], ['a' => 'x']));
    }
}
