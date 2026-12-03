import Groq from 'groq-sdk';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { LLMProvider } from './LLMProvider.js';

export class GroqProvider extends LLMProvider {
  constructor() {
    super();
    this.client = env.GROQ_API_KEY ? new Groq({ apiKey: env.GROQ_API_KEY }) : null;
    this.model = env.GROQ_MODEL || 'openai/gpt-oss-20b';
    this.lastError = null;
  }

  isConfigured() {
    return Boolean(this.client);
  }

  async json({ system, user, schema, cacheKey = null }) {
    const key = cacheKey || this.hashInput({ system, user });
    const cached = this.getCached(key);
    if (cached) return cached;

    if (!this.client) {
      return null;
    }

    let lastError = null;
    let promptUser = user;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const completion = await this.client.chat.completions.create({
          model: this.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${system}\nAlways respond with valid JSON only.` },
            { role: 'user', content: promptUser }
          ]
        });

        const raw = completion.choices?.[0]?.message?.content || '{}';
        const parsedJson = JSON.parse(raw);

        if (schema) {
          const validated = schema.safeParse(parsedJson);
          if (!validated.success) {
            lastError = JSON.stringify(validated.error.flatten());
            promptUser = `${user}\n\nYour previous JSON failed validation with error: ${lastError}. Fix it and return valid JSON only.`;
            continue;
          }
          this.setCached(key, validated.data);
          return validated.data;
        }

        this.setCached(key, parsedJson);
        return parsedJson;
      } catch (err) {
        lastError = err.message;
        logger.warn({ attempt, err: err.message }, 'Groq JSON attempt failed');
        promptUser = `${user}\n\nPrevious attempt failed (${lastError}). Return strictly valid JSON.`;
      }
    }

    this.lastError = lastError;
    logger.error({ lastError }, 'Groq JSON failed after retries');
    return null;
  }

  async text({ system, user }) {
    if (!this.client) return null;
    const completion = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ]
    });
    return completion.choices?.[0]?.message?.content?.trim() || '';
  }
}

export const llm = new GroqProvider();
