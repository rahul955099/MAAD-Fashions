import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { ContactService } from './contact.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { CreateContactMessageDto } from './dto/create-contact-message.dto';

@Controller('contact')
export class ContactController {
  constructor(
    @Inject(ContactService)
    private readonly contactService: ContactService,
  ) {}

  // CREATE CONTACT MESSAGE
  @Post()
  @UseGuards(ThrottlerGuard)
  async createContact(@Body() body: CreateContactMessageDto) {
    return this.contactService.createContact(body);
  }

  // GET ALL CONTACT MESSAGES
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  async getAllContacts() {
    return this.contactService.getAllContacts();
  }

  // GET CONTACT MESSAGE BY ID
  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  async getContactById(@Param('id', ParseIntPipe) id: number) {
    const contact = await this.contactService.getContactById(id);

    if (!contact) {
      throw new NotFoundException(`Contact message with ID ${id} not found`);
    }

    return contact;
  }

  // DELETE CONTACT MESSAGE
  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  async deleteContact(@Param('id', ParseIntPipe) id: number) {
    return this.contactService.deleteContact(id);
  }
}
