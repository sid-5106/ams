'use server';
/**
 * @fileOverview An AI agent that evaluates an engineer's written response to an operational scenario.
 *
 * - evaluateScenarioResponse - A function that handles the scenario response evaluation process.
 * - EvaluateScenarioResponseInput - The input type for the evaluateScenarioResponse function.
 * - EvaluateScenarioResponseOutput - The return type for the evaluateScenarioResponse function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const EvaluateScenarioResponseInputSchema = z.object({
  scenarioQuestion: z.string().describe('The operational scenario question posed to the engineer.'),
  engineerResponse: z.string().describe('The engineer\'s written response to the scenario.'),
  expectedResponseGuidelines: z.string().describe('Key actions or guidelines expected in the response. Provide as a comma-separated list or clear paragraph.')
});
export type EvaluateScenarioResponseInput = z.infer<typeof EvaluateScenarioResponseInputSchema>;

const EvaluateScenarioResponseOutputSchema = z.object({
  score: z.number().int().min(0).max(100).describe('A score from 0 to 100 representing the correctness and completeness of the engineer\'s response based on the scenario and guidelines.'),
  feedback: z.string().describe('Detailed textual feedback on the response, highlighting strengths, weaknesses, and areas for improvement.'),
  adherenceToGuidelines: z.boolean().describe('True if the response largely adheres to the expected guidelines, false otherwise.'),
  missingKeyPoints: z.array(z.string()).describe('A list of critical key points or actions that were missing from the engineer\'s response.'),
  incorrectStatements: z.array(z.string()).describe('A list of any factually incorrect or misleading statements in the engineer\'s response.')
});
export type EvaluateScenarioResponseOutput = z.infer<typeof EvaluateScenarioResponseOutputSchema>;

export async function evaluateScenarioResponse(input: EvaluateScenarioResponseInput): Promise<EvaluateScenarioResponseOutput> {
  return evaluateScenarioResponseFlow(input);
}

const prompt = ai.definePrompt({
  name: 'evaluateScenarioResponsePrompt',
  input: { schema: EvaluateScenarioResponseInputSchema },
  output: { schema: EvaluateScenarioResponseOutputSchema },
  prompt: `You are an expert AMS (Application Management Services) operations evaluator. Your task is to rigorously assess an engineer's response to an operational scenario based on the provided question and expected guidelines.\n\nScenario Question: {{{scenarioQuestion}}}\n\nExpected Response Guidelines: {{{expectedResponseGuidelines}}}\n\nEngineer's Response: {{{engineerResponse}}}\n\nEvaluate the engineer's response strictly.\n- Assign a score from 0 to 100.\n  - 90-100: Excellent, comprehensive, and perfectly aligned with guidelines.\n  - 70-89: Good, mostly correct but with minor omissions or slight deviations.\n  - 50-69: Acceptable, some correct elements but significant gaps or inaccuracies.\n  - 0-49: Poor, largely incorrect, incomplete, or demonstrates a fundamental misunderstanding.\n- Provide detailed feedback, explaining why the given score was assigned. Highlight both correct aspects and areas needing improvement.\n- Determine if the response generally adheres to the provided guidelines.\n- List any critical key points or actions that were expected but missing from the response.\n- List any incorrect or misleading statements present in the response.\n\nRespond in JSON format according to the output schema.`,
});

const evaluateScenarioResponseFlow = ai.defineFlow(
  {
    name: 'evaluateScenarioResponseFlow',
    inputSchema: EvaluateScenarioResponseInputSchema,
    outputSchema: EvaluateScenarioResponseOutputSchema,
  },
  async (input) => {
    const { output } = await prompt(input);
    return output!;
  }
);
