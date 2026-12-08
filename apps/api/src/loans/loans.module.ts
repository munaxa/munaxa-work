import { Module } from '@nestjs/common';
import { LoansController, LoansDispatcher, MyLoansController } from '@work/loans';
import { Dispatcher } from '@work/kernel';

import { DISPATCHER } from '../identity/identity.tokens.js';
import { IdentityModule } from '../identity/identity.module.js';

/** Loans' transport, dispatching through the pipeline the identity module assembled. */
@Module({
  imports: [IdentityModule],
  controllers: [MyLoansController, LoansController],
  providers: [
    {
      provide: LoansDispatcher,
      inject: [DISPATCHER],
      useFactory: (dispatcher: Dispatcher): LoansDispatcher => new LoansDispatcher(dispatcher),
    },
  ],
})
export class LoansModule {}
